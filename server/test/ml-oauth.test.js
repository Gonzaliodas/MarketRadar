import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes,randomUUID,createHash} from 'node:crypto';
import {oauthConfig,createVault,makeAuthorization,exchangeToken,createMercadoLibreOAuth} from '../src/integrations/ml-oauth.js';
import {createApp} from '../src/index.js';
import {createAuth} from '../src/auth.js';
import {hashPassword} from '../src/password.js';

const id='local-owner-demo-12345', origin='https://localhost:3443', secret='TEST-ONLY-ML-secret-abc';
const key=randomBytes(32).toString('hex');
const env={APP_ORIGIN:origin, COOKIE_SECURE:'true', ML_CLIENT_ID:'123456',ML_CLIENT_SECRET:secret,ML_TOKEN_KEY:key,ML_ALLOWED_USER_ID:id,ML_PKCE:'true'};
const config=oauthConfig(env);
const json=(value,status=200)=>new Response(JSON.stringify(value),{status});
test('OAuth: exige HTTPS, owner, clave independiente y configuración completa',()=>{
 assert.equal(config.redirectUri,origin+'/api/integrations/mercadolibre/callback');
 for(const e of [{APP_ORIGIN:'http://localhost:3443'},{APP_ORIGIN:origin+'/path'},{COOKIE_SECURE:'false'},{ML_TOKEN_KEY:'abc'},{ML_ALLOWED_USER_ID:''},{JWT_SECRET:key},{ML_CLIENT_ID:'a'}])assert.equal(oauthConfig({...env,...e}),null);
});
test('OAuth: cifrado autenticado AES-GCM, IV aleatorio y contexto exclusivo',()=>{
 const vault=createVault(key);
 const a=vault.seal('token-secreto','user1:access'),b=vault.seal('token-secreto','user1:access');
 assert.notEqual(a,b);assert.ok(!a.includes('token-secreto'));assert.equal(vault.open(a,'user1:access'),'token-secreto');
 assert.throws(()=>vault.open(a,'user2:access'));
 const parts=a.split('.');parts[2]=randomBytes(16).toString('base64url');assert.throws(()=>vault.open(parts.join('.'),'user1:access'));
});
test('OAuth: URL oficial peruana, state y PKCE S256 sin secretos',()=>{
 const state='random-state',verifier='random-verifier';const url=new URL(makeAuthorization(config,state,verifier));
 assert.equal(url.origin,'https://auth.mercadolibre.com.pe');assert.equal(url.pathname,'/authorization');
 assert.equal(url.searchParams.get('state'),state);assert.equal(url.searchParams.get('redirect_uri'),config.redirectUri);
 assert.equal(url.searchParams.get('code_challenge'),createHash('sha256').update(verifier).digest('base64url'));
 assert.equal(url.searchParams.get('code_challenge_method'),'S256');assert.ok(!url.href.includes(secret)&&!url.href.includes(verifier));
 assert.equal(new URL(makeAuthorization({...config,pkce:false},state,verifier)).searchParams.has('code_challenge'),false);
});
test('OAuth: form POST al endpoint fijo, validación de tokens y errores sanitizados',async()=>{
 const access='test-access-token-01234567',refresh='test-refresh-token-01234567';
 const tokens=await exchangeToken(config,{grant_type:'authorization_code',code:'TEST_CODE',redirect_uri:config.redirectUri,code_verifier:'TEST_VERIFIER'},async(url,opt)=>{
  assert.equal(url,'https://api.mercadolibre.com/oauth/token');assert.equal(opt.method,'POST');assert.equal(opt.redirect,'error');
  assert.equal(opt.body.get('client_secret'),secret);assert.equal(opt.body.get('code_verifier'),'TEST_VERIFIER');assert.equal(opt.body.get('code'),'TEST_CODE');
  return json({access_token:access,refresh_token:refresh,user_id:123,expires_in:21600,token_type:'bearer'});
 });
 assert.equal(tokens.access,access);assert.equal(tokens.refresh,refresh);
 await assert.rejects(exchangeToken(config,{grant_type:'refresh_token'},async()=>json({error:'invalid_grant',detail:secret},400)),e=>e.status===409&&!e.message.includes(secret));
 await assert.rejects(exchangeToken(config,{},async()=>json({access_token:access,token_type:'bearer',user_id:123,expires_in:21600})),e=>e.status===502&&!e.message.includes(access));
});
test('PostgreSQL OAuth: sesión, estado único, PKCE, cuenta MPE, cifrado, renovación serializada y desconexión', {skip:!process.env.TEST_DATABASE_URL},async()=>{
 const {createDatabase}=await import('../src/db.js');
 const prisma=createDatabase(process.env.TEST_DATABASE_URL);
 const mail=randomUUID()+'@demo.invalid', otherMail=randomUUID()+'@demo.invalid',password='Clave-de-prueba-segura-123!';
 const user=await prisma.user.create({data:{email:mail,passwordHash:await hashPassword(password)},select:{id:true,email:true}});
 const other=await prisma.user.create({data:{email:otherMail,passwordHash:await hashPassword(password)},select:{id:true,email:true}});
 const localConfig={...config,ownerId:user.id};
 let exchange=0,refresh=0,site='MPE',challenge='',failRefresh=false;
 const access1='test-access-initial-123456789',refresh1='test-refresh-initial-12345678',access2='test-access-renewed-987654321',refresh2='test-refresh-renewed-98765432';
 const provider=async(url,opt)=>{
  const u=new URL(url);
  if(u.pathname==='/oauth/token'){
   assert.equal(opt.body.get('client_secret'),secret);
   if(opt.body.get('grant_type')==='authorization_code'){
    exchange++;
    assert.equal(opt.body.get('redirect_uri'),localConfig.redirectUri);
    assert.equal(createHash('sha256').update(opt.body.get('code_verifier')).digest('base64url'),challenge);
    return json({access_token:access1,refresh_token:refresh1,user_id:987654,expires_in:21600,token_type:'bearer'});
   }
   refresh++;
   if(failRefresh){assert.equal(opt.body.get('refresh_token'),refresh2);return json({error:'invalid_grant'},400)}
   assert.equal(opt.body.get('refresh_token'),refresh1);
   await new Promise(resolve=>setTimeout(resolve,60));
   return json({access_token:access2,refresh_token:refresh2,user_id:987654,expires_in:21600,token_type:'bearer'});
  }
  assert.ok(['Bearer '+access1,'Bearer '+access2].includes(opt.headers.Authorization));
  if(u.pathname==='/users/me')return json({id:987654,site_id:site,nickname:'Vendedor de prueba'});
  if(u.pathname==='/products/search')return json({results:[{id:'MPE123',name:'Producto de prueba',status:'active'}]});
  throw Error('Unexpected request');
 };
 const oauth=createMercadoLibreOAuth(prisma,localConfig,{fetchImpl:provider});
 const auth=createAuth(prisma,{secret:randomBytes(32).toString('hex'),secure:true,oauthCallbacks:true,origins:[origin]});
 const server=createApp(undefined,auth,{oauth}).listen(0);
 await new Promise(r=>server.once('listening',r));
 const url='http://127.0.0.1:'+server.address().port,base='/api/integrations/mercadolibre';
 const request=(path,method='GET',cookie='',extra={},body={})=>fetch(url+path,{method,redirect:'manual',headers:{'Content-Type':'application/json','X-MarketRadar-Request':'1',Origin:origin,...(cookie?{cookie}:{}),...extra},...(method==='POST'?{body:JSON.stringify(body)}:{})});
 async function login(email){
  const r=await request('/api/auth/login','POST','',{}, {email,password});assert.equal(r.status,200);
  const h=r.headers.get('set-cookie');assert.ok(h.includes('SameSite=Lax')&&h.includes('Secure')&&h.includes('HttpOnly'));return h.split(';')[0];
 }
 async function begin(cookie) {
  const r=await request(base+'/authorize','POST',cookie);assert.equal(r.status,200);
  const raw=await r.text();assert.ok(!raw.includes(secret)&&!raw.includes(key));const u=new URL(JSON.parse(raw).authorizationUrl);challenge=u.searchParams.get('code_challenge');
  return u.searchParams.get('state');
 }
 const callback=(state,cookie,extra='&code=TEST_CODE')=>request(base+'/callback?state='+encodeURIComponent(state)+extra,'GET',cookie);
 const outcome=r=>new URL(r.headers.get('location')).searchParams.get('ml_oauth');
 try{
  const ca=await login(mail),caSecond=await login(mail),cb=await login(otherMail);
  assert.deepEqual(await (await request(base+'/status')).json(),{state:'signin'});
  assert.deepEqual(await (await request(base+'/status','GET',cb)).json(),{state:'restricted'});
  assert.equal((await request(base+'/authorize','POST',cb)).status,403);
  assert.equal((await request(base+'/authorize','POST',ca,{Origin:'https://evil.invalid'})).status,403);
  assert.equal((await request(base+'/catalog?q=teclado','GET',ca)).status,409);
  let state=await begin(ca);
  const attempt=await prisma.mercadoLibreAttempt.findFirst({where:{stateHash:createHash('sha256').update(state).digest('hex')}});assert.ok(attempt&&!JSON.stringify(attempt).includes(state));
  assert.equal(outcome(await callback(state,caSecond)),'invalid');assert.equal(exchange,0);
  assert.equal(outcome(await callback(state,ca,'&error=access_denied')),'cancelled');
  assert.equal(outcome(await callback(state,ca)),'invalid');assert.equal(exchange,0);
  state=await begin(ca);site='MLC';
  assert.equal(outcome(await callback(state,ca)),'wrong_site');assert.equal(exchange,1);
  state=await begin(ca);site='MPE';
  const success=await callback(state,ca);assert.equal(success.status,303);assert.equal(outcome(success),'connected');assert.ok(!success.headers.get('location').includes('TEST_CODE'));assert.equal(exchange,2);
  const status=await (await request(base+'/status','GET',ca)).text();assert.ok(status.includes('connected')&&status.includes('Vendedor de prueba'));assert.ok(!status.includes(access1)&&!status.includes(refresh1));
  let row=await prisma.mercadoLibreConnection.findUniqueOrThrow({where:{userId:user.id}});assert.ok(!JSON.stringify(row).includes(access1)&&!JSON.stringify(row).includes(refresh1));
  assert.equal(createVault(key).open(row.accessCipher,'ml:'+user.id+':987654:access'),access1);
  await prisma.mercadoLibreConnection.update({where:{userId:user.id},data:{expiresAt:new Date(Date.now()-1000)}});
  const [a,b]=await Promise.all([request(base+'/catalog?q=teclado','GET',ca),request(base+'/catalog?q=mouse','GET',ca)]);
  assert.equal(a.status,200);assert.equal(b.status,200);assert.equal(refresh,1);assert.ok((await a.text()).includes('Producto de prueba'));
  row=await prisma.mercadoLibreConnection.findUniqueOrThrow({where:{userId:user.id}});assert.equal(createVault(key).open(row.refreshCipher,'ml:'+user.id+':987654:refresh'),refresh2);
  await prisma.mercadoLibreConnection.update({where:{userId:user.id},data:{expiresAt:new Date(Date.now()-1000)}});
  failRefresh=true;assert.equal((await request(base+'/catalog?q=teclado','GET',ca)).status,409);assert.equal((await (await request(base+'/status','GET',ca)).json()).state,'reauthorize');
  assert.equal((await request(base+'/disconnect','POST',cb)).status,403);
  assert.equal((await request(base+'/disconnect','POST',ca)).status,200);
  assert.equal(await prisma.mercadoLibreConnection.count({where:{userId:user.id}}),0);
  assert.equal((await (await request(base+'/status','GET',ca)).json()).state,'ready');
 }finally{
  await new Promise(r=>server.close(r));await prisma.user.deleteMany({where:{id:{in:[user.id,other.id]}}});await prisma.$disconnect();
 }
});
