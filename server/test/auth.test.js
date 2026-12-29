import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { hashPassword, verifyPassword, validPassword } from '../src/password.js';
import { createAuth } from '../src/auth.js';
import { createApp } from '../src/index.js';
import { createPostgresCatalog } from '../src/postgres-catalog.js';

test('hash scrypt con sal única, verificación y rechazo de claves incorrectas', async () => {
  const password='Una clave de prueba 478!';
  const first=await hashPassword(password), second=await hashPassword(password);
  assert.notEqual(first,second);
  assert.ok(!first.includes(password));
  assert.equal(await verifyPassword(password,first),true);
  assert.equal(await verifyPassword('incorrecta',first),false);
  assert.equal(validPassword('corta'),false);
  assert.equal(await verifyPassword(password,'hash-no-valido'),false);
});

test('sin BD/secret seguro, el modo invitado no simula cuentas', async()=>{
  assert.equal(createAuth({}, {secret:'clave-corta'}),null);
  const server=createApp().listen(0);
  await new Promise(r=>server.once('listening',r));
  try{
    const base='http://127.0.0.1:'+server.address().port;
    assert.deepEqual(await (await fetch(base+'/api/auth/me')).json(),{enabled:false,user:null});
    assert.equal((await fetch(base+'/api/auth/register',{method:'POST'})).status,503);
  }finally{await new Promise(r=>server.close(r))}
});

test('autenticación PostgreSQL: sesiones, protección de rutas y favoritos aislados', { skip: !process.env.TEST_DATABASE_URL }, async()=>{
  const { createDatabase }=await import('../src/db.js');
  const { seedDatabase }=await import('../prisma/seed-data.js');
  const prisma=createDatabase(process.env.TEST_DATABASE_URL);
  const emails=[randomUUID()+'@demo.invalid',randomUUID()+'@demo.invalid'];
  const password='Solo prueba de cuenta 0123!';
  const secret=randomBytes(32).toString('hex');
  const auth=createAuth(prisma,{secret,origins:['http://localhost:5173']});
  let server;
  try{
    await seedDatabase(prisma);
    server=createApp(createPostgresCatalog(prisma),auth).listen(0);
    await new Promise(r=>server.once('listening',r));
    const base='http://127.0.0.1:'+server.address().port;
    async function call(path,method='GET',body=null,cookie='',extra={}){
      const headers={'Content-Type':'application/json','X-MarketRadar-Request':'1',...(cookie?{cookie}:{}),...extra};
      return fetch(base+path,{method,headers,...(body?{body:JSON.stringify(body)}:{})});
    }
    assert.equal((await call('/api/watchlist')).status,401);
    assert.equal((await call('/api/auth/register','POST',{email:emails[0],password},'',{Origin:'https://otro.example'})).status,403);
    assert.equal((await call('/api/auth/register','POST',{email:emails[0],password:'123'})).status,400);
    const a=await call('/api/auth/register','POST',{email:emails[0].toUpperCase(),password});
    assert.equal(a.status,201);
    const header=a.headers.get('set-cookie');
    assert.ok(header.includes('HttpOnly') && header.includes('SameSite=Strict'));
    const ca=header.split(';')[0];
    const aj=await a.json();
    assert.deepEqual(Object.keys(aj.user).sort(),['email','id']);
    assert.equal(aj.user.email,emails[0]);
    const stored=await prisma.user.findUniqueOrThrow({where:{id:aj.user.id}});
    assert.notEqual(stored.passwordHash,password);
    assert.ok(await verifyPassword(password,stored.passwordHash));
    const b=await call('/api/auth/register','POST',{email:emails[1],password});
    assert.equal(b.status,201);
    const cb=b.headers.get('set-cookie').split(';')[0];
    const bj=await b.json();
    assert.equal((await call('/api/auth/register','POST',{email:emails[0],password})).status,409);
    assert.equal((await call('/api/auth/login','POST',{email:emails[0],password:'mala'})).status,401);
    assert.equal((await call('/api/auth/login','POST',{email:'no-existe@demo.invalid',password})).status,401);
    assert.equal((await (await call('/api/auth/me','GET',null,ca)).json()).user.id,aj.user.id);
    assert.equal((await call('/api/auth/me','GET',null,ca+'x')).status,200);
    assert.equal((await (await call('/api/auth/me','GET',null,ca+'x')).json()).user,null);
    assert.equal((await call('/api/watchlist/demo-001','PUT',null,ca)).status,200);
    assert.equal((await call('/api/watchlist/demo-001','PUT',null,ca)).status,200);
    assert.deepEqual((await (await call('/api/watchlist','GET',null,ca)).json()).productIds,['demo-001']);
    assert.deepEqual((await (await call('/api/watchlist','GET',null,cb)).json()).productIds,[]);
    assert.equal((await call('/api/watchlist/demo-001','DELETE',null,cb)).status,200);
    assert.deepEqual((await (await call('/api/watchlist','GET',null,ca)).json()).productIds,['demo-001']);
    assert.equal((await call('/api/watchlist/demo-002','PUT',null,ca,{'X-MarketRadar-Request':'0'})).status,403);
    assert.equal((await call('/api/watchlist/no-existe','PUT',null,ca)).status,404);
    const logout=await call('/api/auth/logout','POST',null,ca);
    assert.equal(logout.status,200);
    assert.equal((await call('/api/watchlist','GET',null,ca)).status,401);
    const logged=await call('/api/auth/login','POST',{email:emails[0],password});
    assert.equal(logged.status,200);
    const newCookie=logged.headers.get('set-cookie').split(';')[0];
    assert.deepEqual((await (await call('/api/watchlist','GET',null,newCookie)).json()).productIds,['demo-001']);
    assert.equal((await call('/api/watchlist/demo-001','DELETE',null,newCookie)).status,200);
    assert.deepEqual((await (await call('/api/watchlist','GET',null,newCookie)).json()).productIds,[]);
    await prisma.session.updateMany({where:{userId:bj.user.id},data:{expiresAt:new Date(Date.now()-60000)}});
    assert.equal((await call('/api/watchlist','GET',null,cb)).status,401);
  }finally{
    if(server)await new Promise(r=>server.close(r));
    await prisma.user.deleteMany({where:{email:{in:emails}}});
    await prisma.$disconnect();
  }
});

test('límite de intentos de autenticación por dirección IP', async () => {
  const auth=createAuth({}, {secret:randomBytes(32).toString('hex')});
  const server=createApp(undefined,auth).listen(0);
  await new Promise(r=>server.once('listening',r));
  try{
    const url='http://127.0.0.1:'+server.address().port+'/api/auth/login';
    const opts={method:'POST',headers:{'Content-Type':'application/json','X-MarketRadar-Request':'1'},body:'{}'};
    for(let i=0;i<10;i++) assert.equal((await fetch(url,opts)).status,400);
    assert.equal((await fetch(url,opts)).status,429);
  }finally{await new Promise(r=>server.close(r))}
});
