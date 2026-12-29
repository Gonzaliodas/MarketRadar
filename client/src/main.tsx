import React,{useEffect,useMemo,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {Radar,LayoutDashboard,Search,Calculator,Bookmark,ArrowDownRight,ArrowUpRight,Menu, X,Package,BarChart3,TrendingDown,RefreshCw,Info,ChevronRight,UserRound,ShieldCheck,LogOut,LockKeyhole,Globe2} from 'lucide-react';
import './style.css';
import Integrations from './Integrations';
type Product={id:string;name:string;category:string;low:number;high:number;offers:number;history:number[]};
type Page='dashboard'|'catalog'|'saved'|'profit'|'account'|'integrations';
type Account={id:string;email:string};
type Result={commission:number;profit:number;margin:number;totalCost:number};
const money=(n:number)=>new Intl.NumberFormat('es-PE',{style:'currency',currency:'PEN'}).format(n);
const nav=[{id:'dashboard',label:'Resumen',icon:LayoutDashboard},{id:'catalog',label:'Explorar productos',icon:Search},{id:'saved',label:'Seguimiento',icon:Bookmark},{id:'profit',label:'Rentabilidad',icon:Calculator},{id:'integrations',label:'Fuentes externas',icon:Globe2},{id:'account',label:'Mi cuenta',icon:UserRound}] as const;
class ApiError extends Error{constructor(message:string,public status:number){super(message)}}
async function request<T=unknown>(path:string,options:RequestInit={}):Promise<T>{
 const response=await fetch(path,{...options,credentials:'same-origin',headers:{'Content-Type':'application/json','X-MarketRadar-Request':'1',...options.headers}});
 const data=await response.json();
 if(!response.ok)throw new ApiError(data.error||'No se pudo completar la solicitud.',response.status);
 return data as T;
}
function Spark({values}:{values:number[]}) {
 if(values.length===0)return <span aria-label="Sin datos históricos">—</span>;
 const min=Math.min(...values),max=Math.max(...values),pts=values.map((v,i)=>[4+(i*104/Math.max(values.length-1,1)),30-(v-min)/(max-min||1)*24]);
 return <svg viewBox="0 0 112 34" role="img" aria-label="Tendencia de precios simulada"><polyline points={pts.map(p=>p.join(',')).join(' ')} fill="none" stroke="#0d9488" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"/></svg>;
}
function App(){
 const [oauthResult]=useState(()=>new URLSearchParams(window.location.search).get('ml_oauth')||'');
 const [page,setPage]=useState<Page>(oauthResult?'integrations':'dashboard'),[mobile,setMobile]=useState(false);
 useEffect(()=>{if(oauthResult){const u=new URL(window.location.href);u.searchParams.delete('ml_oauth');window.history.replaceState(null,'',u.pathname+u.search+u.hash)}},[oauthResult]);
 const [products,setProducts]=useState<Product[]>([]),[loading,setLoading]=useState(true),[error,setError]=useState('');
 const [storage,setStorage]=useState<'memory'|'postgresql'|null>(null);
 const [q,setQ]=useState(''),[category,setCategory]=useState('');
 const [localSaved,setLocalSaved]=useState<string[]>(()=>{try{const x=JSON.parse(localStorage.getItem('mr-watch')||'[]');return Array.isArray(x)?x.filter(v=>typeof v==='string'):[];}catch{return [];}});
 const [user,setUser]=useState<Account|null>(null);
 const [authEnabled,setAuthEnabled]=useState<boolean|null>(null),[registrationAllowed,setRegistrationAllowed]=useState(true),[ownerOnly,setOwnerOnly]=useState(false),[authLoading,setAuthLoading]=useState(true),[authBusy,setAuthBusy]=useState(false),[authError,setAuthError]=useState(''),[authRefresh,setAuthRefresh]=useState(0);
 const [remoteSaved,setRemoteSaved]=useState<string[]|null>(null),[watchBusy,setWatchBusy]=useState(false),[watchError,setWatchError]=useState(''),[watchRefresh,setWatchRefresh]=useState(0);
 const [mode,setMode]=useState<'login'|'register'>('login'),[email,setEmail]=useState(''),[password,setPassword]=useState(''),[confirmation,setConfirmation]=useState('');
 const saved=user?(remoteSaved??[]):localSaved;
 const [fields,setFields]=useState({price:'89.90',cost:'35',shipping:'8',commissionPercent:'15'}),[result,setResult]=useState<Result|null>(null),[calcError,setCalcError]=useState(''),[calculating,setCalculating]=useState(false);
 const [refresh,setRefresh]=useState(0);
 useEffect(()=>{const controller=new AbortController();setLoading(true);setStorage(null);setError('');fetch('/api/products',{signal:controller.signal}).then(r=>{if(!r.ok)throw Error('No se pudo cargar el catálogo.');return r.json()}).then(d=>{setProducts(d.products);setStorage(d.storage==='postgresql'?'postgresql':'memory');setLoading(false)}).catch(e=>{if(e.name!=='AbortError'){setError('No se pudo cargar el catálogo. Comprueba el servidor y, si configuraste PostgreSQL, su conexión.');setLoading(false)}});return()=>controller.abort()},[refresh]);
 useEffect(()=>{try{localStorage.setItem('mr-watch',JSON.stringify(localSaved))}catch{}},[localSaved]);
 useEffect(()=>{
  const controller=new AbortController();setAuthLoading(true);setAuthError('');
  request<{enabled:boolean;user:Account|null;registrationAllowed?:boolean;ownerOnly?:boolean}>('/api/auth/me',{signal:controller.signal}).then(d=>{setAuthEnabled(d.enabled);setRegistrationAllowed(d.registrationAllowed!==false);setOwnerOnly(d.ownerOnly===true);if(d.registrationAllowed===false)setMode('login');setUser(d.user)}).catch(e=>{if(e.name!=='AbortError'){setAuthEnabled(null);setAuthError('No se pudo comprobar la sesión.')}}).finally(()=>{if(!controller.signal.aborted)setAuthLoading(false)});
  return()=>controller.abort();
 },[authRefresh]);
 useEffect(()=>{
  setRemoteSaved(null);setWatchError('');
  if(!user)return;
  const controller=new AbortController();
  request<{productIds:string[]}>('/api/watchlist',{signal:controller.signal}).then(d=>setRemoteSaved(d.productIds)).catch(e=>{if(e.name!=='AbortError'){setWatchError(e.message);if(e.status===401){setUser(null);setAuthError('Tu sesión ha vencido. Vuelve a entrar.')}}});
  return()=>controller.abort();
 },[user?.id,watchRefresh]);
 async function submitAccount(e:React.FormEvent){
  e.preventDefault();setAuthError('');
  if(mode==='register'&&password!==confirmation){setAuthError('Las contraseñas no coinciden.');return}
  setAuthBusy(true);
  try{const d=await request<{user:Account}>('/api/auth/'+mode,{method:'POST',body:JSON.stringify({email,password})});
    setRemoteSaved(null);setUser(d.user);setEmail('');setPassword('');setConfirmation('');changePage('dashboard');
  }catch(e){setAuthError(e instanceof Error?e.message:'No se pudo conectar.')}finally{setAuthBusy(false)}
 }
 async function logout(){
  setAuthBusy(true);setAuthError('');
  try{await request('/api/auth/logout',{method:'POST'});setUser(null);setRemoteSaved(null);setMode('login');setEmail('');setPassword('');}
  catch(e){setAuthError(e instanceof Error?e.message:'No se pudo cerrar la sesión.')}finally{setAuthBusy(false)}
 }
 const displayed=useMemo(()=>products.filter(p=>(page!=='saved'||saved.includes(p.id))&&(!q||p.name.toLowerCase().includes(q.trim().toLowerCase()))&&(!category||p.category===category)),[products,page,q,category,saved]);
 const changePage=(p:Page)=>{setPage(p);setMobile(false);setQ('');setCategory('')};
 async function toggle(id:string){
  if(authLoading||authBusy||watchBusy)return;
  if(!user){setLocalSaved(prev=>prev.includes(id)?prev.filter(x=>x!==id):[...prev,id]);return}
  if(remoteSaved===null)return;
  const remove=remoteSaved.includes(id);
  setWatchBusy(true);setWatchError('');
  try{await request('/api/watchlist/'+encodeURIComponent(id),{method:remove?'DELETE':'PUT'});
   setRemoteSaved(prev=>prev===null?null:remove?prev.filter(x=>x!==id):[...prev,id]);
  }catch(e){setWatchError(e instanceof Error?e.message:'No se pudo guardar.');if(e instanceof ApiError&&e.status===401){setUser(null);setAuthError('Tu sesión ha vencido. Vuelve a entrar.');changePage('account')}}
  finally{setWatchBusy(false)}
 }
 async function calculate(e:React.FormEvent){e.preventDefault();setCalcError('');setResult(null);setCalculating(true);try{if(Object.values(fields).some(v=>!v.trim()))throw Error('Completa todos los campos.');const r=await fetch('/api/profit',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(Object.fromEntries(Object.entries(fields).map(([k,v])=>[k,Number(v)])))});const data=await r.json();if(!r.ok)throw Error(data.error||'No se pudo calcular.');setResult(data)}catch(e){setCalcError(e instanceof Error?e.message:'Error de conexión.')}finally{setCalculating(false)}}
 const count=products.length,offers=products.reduce((n,p)=>n+p.offers,0),avg=count?products.reduce((n,p)=>n+p.low,0)/count:0;
 function table(rows:Product[]){return <div className="table-scroll"><table><thead><tr><th>Producto</th><th>Precio mínimo</th><th>Precio máximo</th><th>Ofertas</th><th>Tendencia</th><th><span className="sr-only">Seguimiento</span></th></tr></thead><tbody>{rows.map(p=><tr key={p.id}><td><div className="product"><span className="product-icon"><Package size={20}/></span><div><strong>{p.name}</strong><small>{p.category}</small></div></div></td><td data-label="Precio mínimo" className="low">{money(p.low)}</td><td data-label="Precio máximo">{money(p.high)}</td><td data-label="Ofertas">{p.offers}</td><td data-label="Tendencia" className="spark"><Spark values={p.history}/></td><td><button className={'icon-button '+(saved.includes(p.id)?'selected':'')} onClick={()=>toggle(p.id)} disabled={authLoading||authBusy||watchBusy||(user!==null&&remoteSaved===null)} aria-pressed={saved.includes(p.id)} aria-label={saved.includes(p.id)?'Quitar de seguimiento':'Guardar producto'} title={saved.includes(p.id)?'Quitar de seguimiento':'Guardar producto'}><Bookmark size={19} fill={saved.includes(p.id)?'currentColor':'none'}/></button></td></tr>)}</tbody></table>{!rows.length&&<div className="empty">No hay productos para mostrar.</div>}</div>}
 return <div className="shell"><aside className={mobile?'sidebar open':'sidebar'}><div className="brand"><span className="brand-icon"><Radar size={26}/></span><div>Market<span>Radar</span><small>Inteligencia comercial</small></div><button className="close" onClick={()=>setMobile(false)} aria-label="Cerrar menú"><X/></button></div><span className="nav-label">ESPACIO DE TRABAJO</span><nav>{nav.map(n=><button key={n.id} onClick={()=>changePage(n.id)} className={page===n.id?'active':''}><n.icon size={19}/>{n.label}{page===n.id&&<ChevronRight size={14} className="nav-arrow"/>}</button>)}</nav><div className="sidebar-foot">{user&&<button className="sidebar-account" onClick={()=>changePage('account')}><UserRound size={17}/><span>{user.email}</span></button>}<span className="status-dot"/> Catálogo de demostración <small>Perú · PEN</small></div></aside>{mobile&&<div className="overlay" onClick={()=>setMobile(false)}/>}<main><header><button className="hamburger icon-button" onClick={()=>setMobile(true)} aria-label="Abrir menú"><Menu/></button><div className="breadcrumb">MarketRadar <ChevronRight size={14}/> {nav.find(n=>n.id===page)?.label}</div><span className="country">PE <span>Perú · PEN</span></span></header><section className="content">
 <div className="page-heading"><div><h1>{page==='dashboard'?'Panorama del mercado':page==='catalog'?'Explorar productos':page==='saved'?'Productos en seguimiento':page==='account'?'Mi cuenta':page==='integrations'?'Fuentes externas':'Calculadora de rentabilidad'}</h1><p>{page==='dashboard'?'Compara precios y encuentra oportunidades comerciales.':page==='catalog'?'Filtra y compara las publicaciones disponibles en el catálogo.':page==='saved'?(user?'Consulta los productos guardados en tu cuenta.':'Consulta los productos guardados en este navegador.'):page==='account'?'Gestiona el acceso y tus productos guardados.':page==='integrations'?'Consulta información actualizada directamente desde sus proveedores.':'Estima tu ganancia neta antes de publicar un producto.'}</p></div>{page!=='profit'&&page!=='account'&&page!=='integrations'&&<button className="secondary" onClick={()=>setRefresh(x=>x+1)} disabled={loading}><RefreshCw size={16}/> Actualizar</button>}</div>
 {page!=='integrations'&&<div className="notice"><Info size={17}/> Catálogo interno de demostración. {storage==='postgresql'?'Almacenados en PostgreSQL.':storage==='memory'?'Modo sin base de datos.':'Consultando almacenamiento.'} Las fuentes externas se consultan por separado.</div>}
 {watchError&&page!=='account'&&<div className="watch-warning" role="alert">{watchError} {user&&<button className="text-button" onClick={()=>setWatchRefresh(n=>n+1)}>Reintentar</button>}</div>}
 {page==='integrations'?<Integrations oauthResult={oauthResult} user={user} onAccount={()=>changePage('account')} onUseCost={cost=>{setFields(prev=>({...prev,cost:cost.toFixed(2)}));setCalcError('');setResult(null);changePage('profit')}}/>:page==='account'?<div className="account-layout"><article className="panel account-card">
   <span className="account-icon"><UserRound size={26}/></span>
   {authLoading?<p className="empty">Comprobando sesión…</p>:authEnabled!==true?<><h2>{authEnabled===false?'Activa tus cuentas':'No se pudo comprobar el acceso'}</h2><p>{authEnabled===false?'Configura PostgreSQL y JWT_SECRET siguiendo el README. Mientras tanto, puedes usar MarketRadar como invitado.':'Comprueba que el servidor está funcionando.'}</p><button className="secondary" onClick={()=>setAuthRefresh(v=>v+1)}>Comprobar conexión</button></>:user?<><h2>Sesión iniciada</h2><p className="account-email">{user.email}</p><div className="account-stat"><Bookmark size={18}/><strong>{remoteSaved===null?'…':remoteSaved.length}</strong> productos guardados</div><button className="primary" onClick={()=>changePage('saved')}>Ver mi seguimiento <ChevronRight size={16}/></button><button className="secondary" onClick={logout} disabled={authBusy||watchBusy}><LogOut size={16}/>{authBusy?'Cerrando…':'Cerrar sesión'}</button></>:<>
     <div className="auth-tabs"><button type="button" aria-pressed={mode==='login'} className={mode==='login'?'selected':''} onClick={()=>{setMode('login');setPassword('');setConfirmation('');setAuthError('')}} disabled={authBusy}>Iniciar sesión</button>{registrationAllowed&&<button type="button" aria-pressed={mode==='register'} className={mode==='register'?'selected':''} onClick={()=>{setMode('register');setPassword('');setConfirmation('');setAuthError('')}} disabled={authBusy}>Crear cuenta</button>}</div>
     <h2>{ownerOnly?'Acceso del propietario':mode==='login'?'Bienvenido a MarketRadar':'Crea tu cuenta'}</h2>{ownerOnly&&<p className="hint">La demostración es pública. Solo el propietario puede acceder a la cuenta privada y vincular Mercado Libre.</p>}
     <form className="auth-form" onSubmit={submitAccount}>
       <label>Correo electrónico<input type="email" autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)} required maxLength={254} disabled={authBusy} placeholder="correo@ejemplo.com"/></label>
       <label>Contraseña<input type="password" autoComplete={mode==='register'?'new-password':'current-password'} value={password} onChange={e=>setPassword(e.target.value)} required minLength={mode==='register'?12:undefined} maxLength={128} disabled={authBusy} placeholder="Contraseña"/></label>
       {mode==='register'&&<><p className="hint">Utiliza una contraseña única de al menos 12 caracteres.</p><label>Confirmar contraseña<input type="password" autoComplete="new-password" required minLength={12} maxLength={128} value={confirmation} onChange={e=>setConfirmation(e.target.value)} disabled={authBusy}/></label></>}
       <button type="submit" className="primary" disabled={authBusy}>{authBusy?'Procesando…':mode==='login'?'Entrar':'Crear mi cuenta'}</button>
     </form>
   </>}
   {authError&&<p role="alert" className="error">{authError}</p>}
 </article><article className="panel account-info"><span className="account-icon"><ShieldCheck size={26}/></span><h2>Tu seguimiento, tu cuenta</h2><p>Los favoritos de tu cuenta se guardan en PostgreSQL y puedes recuperarlos al iniciar sesión.</p><div className="account-feature"><LockKeyhole size={18}/><span>Contraseñas protegidas mediante hash</span></div><div className="account-feature"><Bookmark size={18}/><span>Listas privadas por usuario</span></div><div className="account-feature"><ShieldCheck size={18}/><span>Sesiones con caducidad y cierre de sesión</span></div><p className="hint">Los favoritos guardados como invitado permanecen en este navegador y no se copian automáticamente a tu cuenta.</p></article></div>:page!=='profit'?(loading?<div className="panel empty">Cargando catálogo…</div>:error?<div className="panel empty"><p>{error}</p><button className="primary" onClick={()=>setRefresh(x=>x+1)}>Reintentar</button></div>:<>
 {page==='dashboard'&&<><div className="kpis">{[{label:'Productos analizados',value:String(count),icon:Package,sub:'Catálogo de prueba'},{label:'Ofertas comparadas',value:String(offers),icon:BarChart3,sub:'Publicaciones simuladas'},{label:'Precio mínimo promedio',value:money(avg),icon:TrendingDown,sub:'Promedio del catálogo'},{label:'En seguimiento',value:String(saved.filter(id=>products.some(p=>p.id===id)).length),icon:Bookmark,sub:'Productos guardados'}].map(k=><article className="kpi" key={k.label}><div className="kpi-label">{k.label}<k.icon size={19}/></div><strong>{k.value}</strong><small>{k.sub}</small></article>)}</div><div className="overview"><article className="panel market-chart"><div className="panel-heading"><div><h2>Rango de precios</h2><p>Precio mínimo y máximo por producto</p></div><span className="chart-key"><i/> Mínimo <i/> Máximo</span></div>{products.map(p=><div className="bar-row" key={p.id}><span>{p.name}</span><div className="bars"><div style={{width:(p.high/Math.max(...products.map(x=>x.high))*100)+'%'}}/><div style={{width:(p.low/Math.max(...products.map(x=>x.high))*100)+'%'}}/></div><span>{money(p.low)}</span></div>)}</article><article className="panel opportunity"><span className="opportunity-icon"><Calculator size={26}/></span><h2>¿Cuánto podrías ganar?</h2><p>Calcula comisión, costo de adquisición y envío para conocer el margen de cada venta.</p><button className="primary" onClick={()=>changePage('profit')}>Calcular rentabilidad <ArrowUpRight size={17}/></button></article></div></>}
 <article className="panel"><div className="panel-heading"><div><h2>{page==='dashboard'?'Productos del mercado':page==='saved'?'Tu lista guardada':'Catálogo de productos'}</h2><p>{displayed.length} productos disponibles</p></div>{page==='dashboard'&&<button className="text-button" onClick={()=>changePage('catalog')}>Ver catálogo <ChevronRight size={16}/></button>}</div>{page!=='dashboard'&&<div className="filters"><label className="search"><Search size={18}/><input placeholder="Buscar producto…" value={q} onChange={e=>setQ(e.target.value)}/></label><select aria-label="Categoría" value={category} onChange={e=>setCategory(e.target.value)}><option value="">Todas las categorías</option>{Array.from(new Set(products.map(p=>p.category))).map(c=><option key={c}>{c}</option>)}</select></div>}{table(displayed)}</article></>):<div className="calc-layout"><form className="panel calc-form" onSubmit={calculate}><h2>Datos de la venta</h2><div className="field-grid">{([{key:'price',label:'Precio de venta (S/)'},{key:'cost',label:'Costo del producto (S/)'},{key:'shipping',label:'Costo de envío (S/)'},{key:'commissionPercent',label:'Comisión (%)'}] as const).map(f=><label key={f.key}>{f.label}<input type="number" min="0" max={f.key==='commissionPercent'?100:1000000000} step=".01" required value={fields[f.key]} onChange={e=>{setFields({...fields,[f.key]:e.target.value});setResult(null);setCalcError('')}} disabled={calculating}/></label>)}</div><button className="primary" disabled={calculating}>{calculating?'Calculando…':'Calcular ganancia'}</button>{calcError&&<p role="alert" className="error">{calcError}</p>}<p className="hint">Estimación sin impuestos ni otros gastos. La comisión es ingresada manualmente.</p></form><article className="panel result"><h2>Resultado estimado</h2>{result?<><div className={'result-number '+(result.profit<0?'negative':'')}>{money(result.profit)}</div><p>Ganancia neta estimada</p><div className="result-row"><span>Margen</span><strong>{result.margin}%</strong></div><div className="result-row"><span>Comisión</span><strong>{money(result.commission)}</strong></div><div className="result-row"><span>Costos totales</span><strong>{money(result.totalCost)}</strong></div></>:<p className="empty">Introduce los datos y calcula el resultado.</p>}</article></div>}
 <footer>MarketRadar · v0.6.0 <span>Proyecto Full Stack</span></footer></section></main></div>
}
createRoot(document.getElementById('root')!).render(<App/>);
