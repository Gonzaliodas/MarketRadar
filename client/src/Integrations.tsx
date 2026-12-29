import React,{useEffect,useState} from 'react';
import {ArrowRight,ExternalLink,Globe2,RefreshCw,Search,Wallet,ShoppingBag,Info, Link2, Unlink, ShieldCheck} from 'lucide-react';

type ExchangeRate={source:string;rate:number;type:string;asOf:string;fetchedAt:string;cached:boolean;stale:boolean;outdated:boolean;providerWarning:boolean};
type Status='disabled'|'signin'|'restricted'|'configured'|'ready'|'connected'|'reauthorize';
type StateInfo={state:Status;nickname?:string;sellerId?:string;expiresAt?:string;connectedAt?:string};
type Catalog={source:string;site:string;products:{id:string;name:string;domain:string;status:string}[];fetchedAt:string};
type Listings={source:string;site:string;items:{id:string;title:string;price:number;currency:string;status:string}[];total:number;partial:boolean;fetchedAt:string};
const money=(n:number)=>new Intl.NumberFormat('es-PE',{style:'currency',currency:'PEN'}).format(n);
const day=(s:string)=>new Intl.DateTimeFormat('es-PE',{dateStyle:'medium',timeZone:'UTC'}).format(new Date(s+'T00:00:00Z'));
const timestamp=(s:string)=>new Intl.DateTimeFormat('es-PE',{dateStyle:'short',timeStyle:'short',timeZone:'America/Lima'}).format(new Date(s));
async function get<T>(path:string,signal?:AbortSignal):Promise<T>{
 const response=await fetch('/api/integrations/'+path,{signal,credentials:'same-origin'});
 const data=await response.json().catch(()=>null);
 if(!response.ok||!data)throw new Error(data?.error||'No se pudo comunicar con el servidor.');
 return data as T;
}
export default function Integrations({user,onUseCost,onAccount,oauthResult}:{user:{id:string;email:string}|null;onUseCost:(cost:number)=>void;onAccount:()=>void;oauthResult:string}){
 return <div className="integrations-layout"><Exchange onUseCost={onUseCost}/><Marketplace key={user?.id??'guest'} onAccount={onAccount} oauthResult={oauthResult}/></div>
}
function Exchange({onUseCost}:{onUseCost:(cost:number)=>void}){
 const [rate,setRate]=useState<ExchangeRate|null>(null),[error,setError]=useState(''),[refresh,setRefresh]=useState(0),[busy,setBusy]=useState(true),[input,setInput]=useState('100');
 useEffect(()=>{
  const c=new AbortController();setBusy(true);setError('');setRate(null);
  get<ExchangeRate>('exchange-rate',c.signal).then(setRate).catch(e=>{if(!c.signal.aborted)setError(e.message)}).finally(()=>{if(!c.signal.aborted)setBusy(false)});
  return()=>c.abort();
 },[refresh]);
 const amount=Number(input),converted=rate&&input.trim()&&Number.isFinite(amount)&&amount>=0&&amount<=1000000000?amount*rate.rate:null;
 return <article className="panel source-panel">
  <div className="source-head"><span className="source-icon"><Wallet size={23}/></span><div><h2>Tipo de cambio USD / PEN</h2><p>Banco Central de Reserva del Perú</p></div><span className={'source-badge '+(rate?'available':'neutral')}>{busy?'Consultando':rate?'Dato BCRP':'Sin dato'}</span></div>
  {busy?<p className="empty" role="status">Consultando la fuente oficial…</p>:error?<div className="source-callout"><Info size={18}/><p role="alert">{error} Puedes utilizar la calculadora con un costo ingresado manualmente.</p></div>:rate&&<>
   <div className="exchange-value"><small>1 USD equivale a</small><strong>{new Intl.NumberFormat('es-PE',{style:'currency',currency:'PEN',maximumFractionDigits:4}).format(rate.rate) }<span className="sr-only"> soles</span></strong><p>Tasa de referencia: <b>{rate.rate.toLocaleString('es-PE',{maximumFractionDigits:6})}</b> PEN · {rate.type}</p></div>
   <div className="source-meta"><span>Fecha del dato <b>{day(rate.asOf)}</b></span><span>Consulta (Perú) <b>{timestamp(rate.fetchedAt)}</b></span></div>
   {(rate.stale||rate.outdated||rate.providerWarning)&&<div className="source-callout"><Info size={17}/><p>{rate.stale?'El proveedor no respondió; se muestra el último dato disponible en caché. ':''}{rate.outdated?'La observación tiene más de siete días. ':''}{rate.providerWarning?'El BCRP incluyó un aviso técnico al final de una respuesta con datos válidos. ':''}Verifica la fecha antes de tomar decisiones.</p></div>}
   <div className="converter"><label>Monto en dólares (USD)<input type="number" min="0" max="1000000000" step=".01" value={input} onChange={e=>setInput(e.target.value)}/></label><div className="converted"><span>Equivalente estimado (PEN)</span><strong>{converted!==null?money(converted):'—'}</strong></div></div>
   <button className="primary" disabled={converted===null||converted>1000000000} onClick={()=>converted!==null&&onUseCost(converted)}>Usar en rentabilidad <ArrowRight size={16}/></button>
   <p className="hint">Tipo de cambio referencial; no es una cotización bancaria ni incluye comisiones.</p>
  </>}
  <div className="source-actions"><a href="https://estadisticas.bcrp.gob.pe/estadisticas/series/diarias/resultados/PD04638PD/html" target="_blank" rel="noreferrer">Fuente oficial <ExternalLink size={13}/></a><button className="secondary" disabled={busy} onClick={()=>setRefresh(n=>n+1)}><RefreshCw size={15}/>Actualizar</button></div>
 </article>
}
const outcomes:Record<string,string>={connected:'Autorización completada.',cancelled:'Cancelaste la autorización. Puedes volver a intentarlo.',wrong_site:'La cuenta autorizada no pertenece a Mercado Libre Perú (MPE).',invalid:'La sesión o solicitud de autorización caducó. Inicia sesión y vuelve a conectar.',failed:'No se pudo completar la autorización. Revisa tu aplicación, permisos y credenciales.'};
async function post<T>(path:string):Promise<T>{
 const r=await fetch('/api/integrations/mercadolibre/'+path,{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json','X-MarketRadar-Request':'1'},body:'{}'});
 const d=await r.json().catch(()=>null);if(!r.ok||!d)throw new Error(d?.error||'No se pudo completar la solicitud.');return d as T;
}
function Marketplace({onAccount,oauthResult}:{onAccount:()=>void;oauthResult:string}){
 const [notice,setNotice]=useState(oauthResult);
 const [status,setStatus]=useState<Status|null>(null),[info,setInfo]=useState<StateInfo|null>(null),[statusBusy,setStatusBusy]=useState(true),[statusError,setStatusError]=useState(''),[refresh,setRefresh]=useState(0);
 const [query,setQuery]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[catalog,setCatalog]=useState<Catalog|null>(null),[listings,setListings]=useState<Listings|null>(null);
 useEffect(()=>{
  const c=new AbortController();setStatusBusy(true);setStatusError('');setStatus(null);setInfo(null);setCatalog(null);setListings(null);
  get<StateInfo>('mercadolibre/status',c.signal).then(d=>{setStatus(d.state);setInfo(d)}).catch(e=>{if(!c.signal.aborted)setStatusError(e.message)}).finally(()=>{if(!c.signal.aborted)setStatusBusy(false)});
  return()=>c.abort();
 },[refresh]);
 async function load(kind:'catalog'|'listings'){
  setBusy(true);setError('');setCatalog(null);setListings(null);
  try{if(kind==='catalog')setCatalog(await get<Catalog>('mercadolibre/catalog?q='+encodeURIComponent(query.trim())));else setListings(await get<Listings>('mercadolibre/listings'))}
  catch(e){setError(e instanceof Error?e.message:'No se pudo consultar Mercado Libre.')}finally{setBusy(false)}
 }
 async function connect(){
  setBusy(true);setError('');setNotice('');
  try{const d=await post<{authorizationUrl:string}>('authorize');const u=new URL(d.authorizationUrl);if(u.origin!=='https://auth.mercadolibre.com.pe'||u.pathname!=='/authorization')throw Error('URL de autorización no válida.');window.location.assign(u.toString())}
  catch(e){setError(e instanceof Error?e.message:'No se pudo iniciar la autorización.');setBusy(false)}
 }
 async function disconnect(){
  if(!window.confirm('¿Quitar los tokens almacenados en MarketRadar? Para revocar el permiso también debes hacerlo en Mercado Libre.'))return;
  setBusy(true);setError('');setNotice('');
  try{await post('disconnect');setCatalog(null);setListings(null);setRefresh(n=>n+1)}catch(e){setError(e instanceof Error?e.message:'No se pudo desconectar.')}finally{setBusy(false)}
 }
 const title=status==='connected'?'Cuenta vinculada':status==='ready'?'Listo para conectar':status==='reauthorize'?'Requiere reconexión':status==='configured'?'Credencial configurada':status==='restricted'?'Acceso restringido':status==='signin'?'Requiere sesión':'Pendiente de autorización';
 return <article className="panel source-panel">
  <div className="source-head"><span className="source-icon marketplace-icon"><ShoppingBag size={23}/></span><div><h2>Mercado Libre Perú</h2><p>Catálogo y publicaciones propias</p></div><span className={'source-badge '+(status==='connected'?'available':'neutral')}>{statusBusy?'Consultando':statusError?'Sin conexión':title}</span></div>
  {notice&&outcomes[notice]&&(notice!=='connected'||status==='connected')&&<div className={'source-callout '+(notice==='connected'?'oauth-success':'')} role="status"><Info size={17}/><p>{outcomes[notice]}</p></div>}
  {statusBusy?<p className="empty" role="status">Comprobando integración…</p>:statusError?<p className="error" role="alert">{statusError}</p>:status==='configured'||status==='connected'?<>
    {status==='connected'&&<div className="ml-account"><ShieldCheck size={23}/><div><strong>{info?.nickname||'Cuenta autorizada'}</strong><small>ID {info?.sellerId} · Solo lectura</small><small>{info?.expiresAt?'Vencimiento del token: '+timestamp(info.expiresAt)+' (Perú)':''}</small></div><button className="secondary" onClick={()=>void disconnect()} disabled={busy}><Unlink size={15}/>Desvincular</button></div>}
    <p>Consulta el catálogo oficial o tus publicaciones activas.</p>
    <form className="external-search" onSubmit={e=>{e.preventDefault();void load('catalog')}}><label>Producto o código de barras<input placeholder="Ej. teclado inalámbrico" maxLength={120} minLength={2} value={query} onChange={e=>setQuery(e.target.value)} required disabled={busy}/></label><button className="primary" disabled={busy||query.trim().length<2}><Search size={16}/>Buscar</button></form>
    <button className="secondary" onClick={()=>void load('listings')} disabled={busy}><ShoppingBag size={16}/>Consultar mis publicaciones</button>
    {busy&&<p className="empty" role="status">Consultando Mercado Libre…</p>}

    {catalog&&<div className="external-results"><h3>Catálogo oficial · {catalog.products.length} resultados</h3><p>Identificación de productos, sin precios de publicaciones. Consulta: {timestamp(catalog.fetchedAt)} (Perú).</p>{catalog.products.length?catalog.products.map(p=><div className="external-row" key={p.id}><strong>{p.name}</strong><small>{p.id} · {p.domain||'Sin dominio'}</small></div>):<p className="empty">Sin coincidencias.</p>}</div>}
    {listings&&<div className="external-results"><h3>Tus publicaciones · {listings.items.length} de {listings.total}</h3><p>Precios de las publicaciones de la cuenta autorizada. Consulta: {timestamp(listings.fetchedAt)} (Perú).</p>{listings.partial&&<p className="error">Algunos detalles no estuvieron disponibles en PEN.</p>}{listings.items.length?listings.items.map(p=><div className="external-row listing" key={p.id}><div><strong>{p.title}</strong><small>{p.id} · {p.status}</small></div><b>{money(p.price)}</b></div>):<p className="empty">No hay publicaciones disponibles.</p>}</div>}
  </>:<div className="integration-disabled"><Globe2 size={32}/><h3>{title}</h3><p>{status==='ready'?'Conecta tu cuenta de Mercado Libre en la página oficial. MarketRadar solo solicitará acceso a los recursos habilitados en tu aplicación.':status==='reauthorize'?'La credencial dejó de ser válida. Autoriza de nuevo tu cuenta.':status==='disabled'?'Configura la aplicación, los secretos privados y el origen HTTPS siguiendo docs/oauth-mercadolibre.md. No necesitas compartir tu contraseña.':status==='signin'?'Inicia sesión con la cuenta autorizada de MarketRadar.':'La integración está asignada a otra cuenta de MarketRadar.'}</p>{status==='signin'&&<button className="primary" onClick={onAccount}>Ir a mi cuenta</button>}{(status==='ready'||status==='reauthorize')&&<button className="primary" disabled={busy} onClick={()=>void connect()}><Link2 size={16}/>{busy?'Redirigiendo…':'Conectar Mercado Libre'}</button>}{status==='reauthorize'&&<button className="secondary" disabled={busy} onClick={()=>void disconnect()}>Desvincular</button>}<small>Sin autorización no se consultan precios ni publicaciones reales.</small></div>}
  {error&&<p role="alert" className="error">{error}</p>}
  <div className="source-actions"><a href="https://developers.mercadolibre.com.pe/" target="_blank" rel="noreferrer">Documentación de API <ExternalLink size={13}/></a><button className="secondary" disabled={statusBusy||busy} onClick={()=>setRefresh(n=>n+1)}><RefreshCw size={15}/>Comprobar</button></div>
 </article>
}
