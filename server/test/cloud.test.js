import test from 'node:test';
import assert from 'node:assert/strict';
import { request } from 'node:http';
import { randomBytes, randomUUID } from 'node:crypto';
import { cloudConfig } from '../src/cloud.js';
import { createApp } from '../src/index.js';
import { createAuth } from '../src/auth.js';
import { createDatabase } from '../src/db.js';
import { bootstrapOwner } from '../prisma/cloud-init.js';
const origin='https://market-demo.onrender.com', host=new URL(origin).host;
const env={PUBLIC_DEMO:'true',APP_ORIGIN:origin,COOKIE_SECURE:'true',JWT_SECRET:randomBytes(32).toString('hex'),DATABASE_URL:'postgresql://test:fake@database.neon.tech/test?sslmode=require'};
test('public mode fails closed; Render cannot disable protection',()=>{
  assert.equal(cloudConfig({}),null);
  assert.equal(cloudConfig({...env,PUBLIC_DEMO:'false',RENDER_EXTERNAL_URL:origin}).origin,origin);
  for(const bad of [{APP_ORIGIN:'https://localhost:3001'},{COOKIE_SECURE:'false'},{JWT_SECRET:'weak'},{DATABASE_URL:'postgresql://x:y@localhost:5432/x?sslmode=require'},{DATABASE_URL:'postgresql://x:y@db.neon.tech/x'},{TRUST_PROXY_HOPS:'2'},{OWNER_EMAIL:'invalid'}]){
    assert.throws(()=>cloudConfig({...env,...bad}));
  }
});
// Native HTTP client permits setting Host; fetch deliberately rewrites that header.
function proxyFetch(url,options={}){
  return new Promise((resolve,reject)=>{
    const req=request(url,{method:options.method||'GET',headers:options.headers||{}},res=>{
      const chunks=[];res.on('data',c=>chunks.push(c));res.on('end',()=>{
        const headers=new Headers();for(let i=0;i<res.rawHeaders.length;i+=2)headers.append(res.rawHeaders[i],res.rawHeaders[i+1]);
        resolve(new Response(Buffer.concat(chunks),{status:res.statusCode,headers}));
      });res.on('error',reject);
    });req.on('error',reject);req.end(options.body);
  });
}
const proxyHeaders={'Host':host,'X-Forwarded-Proto':'https','X-Forwarded-For':'192.0.2.17'};
async function withServer(app,fn){
  const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));
  try{await fn('http://127.0.0.1:'+server.address().port)}finally{await new Promise(r=>server.close(r))}
}
test('cloud TLS origin, headers, health probe and public catalog',async()=>{
  await withServer(createApp(undefined,null,{cloud:cloudConfig(env)}),async url=>{
    assert.equal((await proxyFetch(url+'/api/health')).status,200);
    assert.equal((await proxyFetch(url+'/api/products')).status,400);
    assert.equal((await proxyFetch(url+'/api/products',{headers:{...proxyHeaders,Host:'wrong.example'}})).status,400);
    const response=await proxyFetch(url+'/api/products',{headers:proxyHeaders});
    assert.equal(response.status,200);assert.match(response.headers.get('strict-transport-security'),/max-age=/);
    assert.match(response.headers.get('content-security-policy'),/frame-ancestors 'none'/);
  });
});
test('PostgreSQL public owner provisioned once; no guest registration, strict origin, protected cookie', {skip:!process.env.TEST_DATABASE_URL},async()=>{
  const prisma=createDatabase(process.env.TEST_DATABASE_URL);
  const email='owner-'+randomUUID()+'@example.com', password='test-password-unique-06';
  try{
    assert.equal(await bootstrapOwner(prisma,email,password),true);
    assert.equal(await bootstrapOwner(prisma,email,'second-password-unique-06'),false);
    const cfg=cloudConfig({...env,OWNER_EMAIL:email});
    const auth=createAuth(prisma,{secret:env.JWT_SECRET,secure:true,origins:[origin],ownerOnly:true,ownerEmail:email,oauthCallbacks:true});
    await withServer(createApp(undefined,auth,{cloud:cfg}),async url=>{
      const headers={...proxyHeaders,'Content-Type':'application/json','X-MarketRadar-Request':'1',Origin:origin};
      const post=(route,body,h=headers)=>proxyFetch(url+'/api/auth/'+route,{method:'POST',headers:h,body:JSON.stringify(body)});
      assert.equal((await post('register',{email:'guest@example.com',password})).status,403);
      assert.equal((await post('login',{email,password},{...headers,Origin:'https://other.invalid'})).status,403);
      assert.equal((await post('login',{email,password:'second-password-unique-06'})).status,401);
      const login=await post('login',{email,password});assert.equal(login.status,200);
      const cookie=login.headers.get('set-cookie');assert.match(cookie,/__Host-mr_session=/);assert.match(cookie,/Secure/i);assert.match(cookie,/HttpOnly/i);
      const me=await proxyFetch(url+'/api/auth/me',{headers:{...proxyHeaders,Cookie:cookie.split(';')[0]}});
      const data=await me.json();assert.equal(data.registrationAllowed,false);assert.equal(data.user.email,email);
    });
  }finally{await prisma.user.deleteMany({where:{email}});await prisma.$disconnect()}
});
