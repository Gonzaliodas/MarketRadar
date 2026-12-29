import { rateLimit } from 'express-rate-limit';
import { IntegrationError } from './http.js';

function replyError(res,e) {
  if(e instanceof IntegrationError) return res.status(e.status).json({error:e.message});
  return res.status(502).json({error:'No se pudo completar la consulta externa.'});
}
export function mountIntegrations(app,{bcrp,marketplace,auth,oauth}) {
  const limiter=rateLimit({windowMs:60_000,limit:30,standardHeaders:'draft-7',legacyHeaders:false,message:{error:'Límite de consultas alcanzado. Espera un minuto.'}});
  const oauthLimit=()=>rateLimit({windowMs:60_000,limit:10,standardHeaders:'draft-7',legacyHeaders:false,message:{error:'Espera un minuto antes de repetir la autorización.'}});
  const base='/api/integrations/mercadolibre';
  app.use('/api/integrations',(_,res,next)=>{res.set('Cache-Control','no-store');res.set('Referrer-Policy','no-referrer');next()});
  app.get('/api/integrations/exchange-rate',limiter,async(_,res)=>{
    try {res.json(await bcrp.latest());} catch(e){replyError(res,e)}
  });
  async function account(req) {
    if(!auth) return null;
    return await auth.getSession(req);
  }
  app.get(base+'/status',async(req,res)=>{
    try{
      if((!oauth&&!marketplace.configured)||!auth)return res.json({state:'disabled'});
      const user=(await account(req))?.user;
      if(!user)return res.json({state:'signin'});
      if(oauth)return res.json(oauth.permitted(user)?await oauth.status(user):{state:'restricted'});
      return res.json({state:marketplace.permitted(user)?'configured':'restricted'});
    }catch{res.status(503).json({error:'No se pudo comprobar la sesión o conexión.'})}
  });
  if(oauth&&auth) {
    const write=auth.protectWrite;
    app.post(base+'/authorize',write,oauthLimit(),async(req,res)=>{
      try{
        const session=await account(req);
        if(!session)return res.status(401).json({error:'Inicia sesión para autorizar.'});
        if(!oauth.permitted(session.user))return res.status(403).json({error:'Esta cuenta no tiene permiso.'});
        res.json({authorizationUrl:await oauth.begin(session)});
      }catch(e){replyError(res,e)}
    });
    app.get(base+'/callback',oauthLimit(),async(req,res)=>{
      let result='failed';
      try{
        const session=await account(req);
        if(!session)result='invalid';
        else result=await oauth.complete(session,{state:req.query.state,code:req.query.code,error:req.query.error});
      }catch{}
      // Nunca se reenvían el código, state, los tokens ni mensajes del proveedor.
      const next=new URL('/',oauth.origin);
      next.searchParams.set('ml_oauth', ['connected','cancelled','wrong_site','failed','invalid'].includes(result)?result:'failed');
      res.redirect(303,next.toString());
    });
    app.post(base+'/disconnect',write,oauthLimit(),async(req,res)=>{
      try{
        const session=await account(req);
        if(!session)return res.status(401).json({error:'Inicia sesión para desvincular.'});
        if(!oauth.permitted(session.user))return res.status(403).json({error:'Esta cuenta no tiene permiso.'});
        await oauth.disconnect(session.user);
        res.json({ok:true});
      }catch(e){replyError(res,e)}
    });
  }
  async function owner(req,res,next){
    try{
      if((!oauth&&!marketplace.configured)||!auth)return res.status(503).json({error:'Configura la autorización de Mercado Libre en el servidor.'});
      const user=(await account(req))?.user;
      if(!user)return res.status(401).json({error:'Inicia sesión para consultar Mercado Libre.'});
      if(!(oauth?oauth.permitted(user):marketplace.permitted(user)))return res.status(403).json({error:'Esta cuenta no tiene acceso a la integración.'});
      req.mlUser=user;
      next();
    }catch{res.status(503).json({error:'No se pudo comprobar la sesión.'})}
  }
  async function service(req){return oauth?oauth.access(req.mlUser):marketplace}
  app.get(base+'/catalog',owner,limiter,async(req,res)=>{
    try{
      const q=req.query.q;
      if(typeof q!=='string'||q.trim().length<2||q.trim().length>120)throw new IntegrationError(400,'Escribe entre 2 y 120 caracteres.');
      res.json(await (await service(req)).search(q));
    }catch(e){replyError(res,e)}
  });
  app.get(base+'/listings',owner,limiter,async(req,res)=>{
    try{res.json(await (await service(req)).listings());}catch(e){replyError(res,e)}
  });
}
