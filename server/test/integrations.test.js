import test from 'node:test';
import assert from 'node:assert/strict';
import {parseBcrpData,createBcrpService,readBcrpPayload} from '../src/integrations/bcrp.js';
import {createMercadoLibreService} from '../src/integrations/mercadolibre.js';
import {readProviderJson} from '../src/integrations/http.js';
import {createApp,demoCatalog} from '../src/index.js';

const data={periods:[{name:'23.Dic.26',values:['3.45']},{name:'28.Dic.26',values:['3.41123']},{name:'29.Dic.26',values:['n.d.']},{name:'30.Dic.26',values:['4']},{name:'31.Nov.26',values:['8']}]};
const now=()=>Date.parse('2026-12-29T16:00:00Z');
const json=(value,status=200)=>new Response(JSON.stringify(value),{status});
const token='secret-test-token-only-00001';
const user={id:'local-user-demo-01'};
test('BCRP: selecciona la observación más reciente válida, no fechas futuras ni n.d.',()=>{
 assert.deepEqual(parseBcrpData(data,'2026-12-29'),{rate:3.41123,asOf:'2026-12-28'});
 assert.throws(()=>parseBcrpData({periods:[{name:'29.Dic.26',values:['n.d.']}]},'2026-12-29'),/observación válida/);
 assert.throws(()=>parseBcrpData({},'2026-12-29'),/sin observaciones/);
});
test('BCRP: caché, concurrencia, recuperación de fallos y caducidad',async()=>{
 let calls=0,time=now(),fail=false;
 const service=createBcrpService({now:()=>time,ttl:100,staleTtl:1000,fetchImpl:async(u,o)=>{
  calls++;assert.match(String(u),/^https:\/\/estadisticas\.bcrp\.gob\.pe\/estadisticas\/series\/api\/PD04638PD\/json\//);assert.equal(o.headers.Authorization,undefined);
  if(fail)throw Error('provider timeout');
  return json(data);
 }});
 const [a,b]=await Promise.all([service.latest(),service.latest()]);
 assert.equal(calls,1);assert.deepEqual(a,b);assert.equal(a.source,'BCRPData');assert.equal(a.series,'PD04638PD');assert.equal(a.rate,3.41123);assert.equal(a.cached,false);assert.equal(a.stale,false);assert.equal(a.outdated,false);
 assert.equal((await service.latest()).cached,true);assert.equal(calls,1);
 time+=200;fail=true;const stale=await service.latest();assert.equal(stale.stale,true);assert.equal(stale.fetchedAt,a.fetchedAt);
 time+=1000;await assert.rejects(service.latest(),/No se pudo conectar/);
});
test('BCRP: indica si el dato disponible tiene más de siete días',async()=>{
 const service=createBcrpService({now,fetchImpl:async()=>json({periods:[{name:'01.Dic.26',values:['3.40']}]})});
 assert.equal((await service.latest()).outdated,true);
});
test('proveedor: límites, errores y respuesta inválida sin exponer credenciales',async()=>{
 for(const status of [401,403,429,500]){
  await assert.rejects(readProviderJson('https://test.invalid',{token,fetchImpl:async()=>json({token},status)}),e=>e.status===(status===429?429:502)&&!e.message.includes(token));
 }
 await assert.rejects(readProviderJson('https://test.invalid',{fetchImpl:async()=>new Response('<html>error</html>')}),/respuesta no válida/);
});
test('Mercado Libre: consulta oficial de catálogo MPE con credencial y código de barras, sin precios inventados',async()=>{
 const calls=[];
 const ml=createMercadoLibreService({token,allowedUserId:user.id,fetchImpl:async(u,o)=>{
  calls.push(String(u));assert.equal(o.headers.Authorization,'Bearer '+token);
  return json({results:[{id:'MPE1234',name:'Teclado',status:'active',domain_id:'MPE-KEYBOARDS',price:999},{id:'MLA7777',name:'Otro país'}]});
 }});
 assert.equal(ml.configured,true);assert.equal(ml.permitted(user),true);assert.equal(ml.permitted({id:'other-user-demo-01'}),false);
 const a=await ml.search('teclado');assert.equal(a.products.length,1);assert.equal(a.products[0].name,'Teclado');assert.equal(a.products[0].price,undefined);
 const url=new URL(calls[0]);assert.equal(url.origin,'https://api.mercadolibre.com');assert.equal(url.pathname,'/products/search');assert.equal(url.searchParams.get('site_id'),'MPE');assert.equal(url.searchParams.get('q'),'teclado');
 await ml.search('1234567890123');assert.equal(new URL(calls[1]).searchParams.get('product_identifier'),'1234567890123');
 await assert.rejects(ml.search('x'),e=>e.status===400);
});
test('Mercado Libre: publicaciones exclusivamente propias, limitadas a Perú y PEN',async()=>{
 const call=[];
 const ml=createMercadoLibreService({token,allowedUserId:user.id,fetchImpl:async(u,o)=>{
  call.push(u.pathname);assert.equal(o.headers.Authorization,'Bearer '+token);
  if(u.pathname==='/users/me')return json({id:12345,site_id:'MPE'});
  if(u.pathname==='/users/12345/items/search')return json({results:['MPE11','MPE22','MLA1'],paging:{total:3}});
  assert.equal(u.pathname,'/items/bulk');assert.equal(u.searchParams.get('ids'),'MPE11,MPE22');
  return json([{status_code:200,body:{id:'MPE11',title:'Teclado',price:29.9,currency_id:'PEN',status:'active'}},{status_code:200,body:{id:'MPE22',title:'Mouse',price:40,currency_id:'USD'}},{status_code:200,body:{id:'MPE999',title:'Ajeno',price:100,currency_id:'PEN'}}]);
 }});
 const result=await ml.listings();assert.deepEqual(call,['/users/me','/users/12345/items/search','/items/bulk']);assert.equal(result.items.length,1);assert.equal(result.items[0].price,29.9);assert.equal(result.partial,true);
 const foreign=createMercadoLibreService({token,allowedUserId:user.id,fetchImpl:async()=>json({id:12345,site_id:'MLC'})});await assert.rejects(foreign.listings(),e=>e.status===403);
});
test('rutas: modo invitado recibe tipo de cambio, no accede a marketplace no configurado',async()=>{
 const bcrp=createBcrpService({now,fetchImpl:async()=>json(data)});
 const server=createApp(demoCatalog,null,{bcrp}).listen(0);
 await new Promise(r=>server.once('listening',r));
 try{
  const base='http://127.0.0.1:'+server.address().port+'/api/integrations';
  const rate=await fetch(base+'/exchange-rate');assert.equal(rate.status,200);assert.equal(rate.headers.get('cache-control'),'no-store');assert.equal((await rate.json()).rate,3.41123);
  assert.deepEqual(await (await fetch(base+'/mercadolibre/status')).json(),{state:'disabled'});
  assert.equal((await fetch(base+'/mercadolibre/catalog?q=hola')).status,503);
 }finally{await new Promise(r=>server.close(r))}
});
test('rutas: solo el usuario autorizado puede consultar, no se devuelve token',async()=>{
 const auth={mount(){},async getSession(req){const id=req.headers['x-test-user'];return id?{user:{id}}:null}};
 const ml=createMercadoLibreService({token,allowedUserId:user.id,fetchImpl:async()=>json({results:[{id:'MPE123',name:'Prueba'}]})});
 const server=createApp(demoCatalog,auth,{marketplace:ml}).listen(0);
 await new Promise(r=>server.once('listening',r));
 try{
  const base='http://127.0.0.1:'+server.address().port+'/api/integrations/mercadolibre';
  const as=(id,path)=>fetch(base+path,{headers:{'x-test-user':id}});
  assert.deepEqual(await (await fetch(base+'/status')).json(),{state:'signin'});
  assert.equal((await fetch(base+'/catalog?q=hola')).status,401);
  assert.equal((await as('other-user-demo-01','/catalog?q=hola')).status,403);
  assert.deepEqual(await (await as(user.id,'/status')).json(),{state:'configured'});
  assert.equal((await as(user.id,'/catalog?q=x')).status,400);
  const res=await as(user.id,'/catalog?q=hola');assert.equal(res.status,200);const body=await res.text();assert.ok(body.includes('Prueba'));assert.ok(!body.includes(token));
 }finally{await new Promise(r=>server.close(r))}
});

test('BCRP: acepta únicamente JSON completo seguido de un aviso conocido; rechaza HTML o JSON incompleto',async()=>{
 const diagnostic="<br />\n<font size='1'><table class='xdebug-error xe-notice'>aviso</table></font>";
 const body=JSON.stringify(data);
 assert.deepEqual(await readBcrpPayload(new Response(body+diagnostic)),{payload:data,providerWarning:true});
 await assert.rejects(readBcrpPayload(new Response(body.slice(0,-1)+diagnostic)));
 await assert.rejects(readBcrpPayload(new Response('<html>error</html>')));
});
