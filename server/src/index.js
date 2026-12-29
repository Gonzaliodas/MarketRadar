import express from 'express';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import { existsSync, readFileSync } from 'node:fs';
import { createServer as createHttpsServer } from 'node:https';
import { fileURLToPath } from 'node:url';
import { searchProducts } from './catalog.js';
import { calculateProfit } from './profit.js';
import { createAuth } from './auth.js';
import { createBcrpService } from './integrations/bcrp.js';
import { createMercadoLibreService } from './integrations/mercadolibre.js';
import { oauthConfig, createMercadoLibreOAuth } from './integrations/ml-oauth.js';
import { cloudConfig } from './cloud.js';
import { mountIntegrations } from './integrations/routes.js';

export const demoCatalog = {
  storage: 'memory',
  async health() {},
  async search(q, category) { return searchProducts(q, category); },
};

export function createApp(catalog = demoCatalog, auth = null, {bcrp=createBcrpService(),marketplace=createMercadoLibreService(),oauth=null,cloud=null} = {}) {
  const app = express();
  app.disable('x-powered-by');
  if(cloud){
    app.set('trust proxy',cloud.proxyHops);
    app.use(helmet({
      contentSecurityPolicy:{directives:{
        defaultSrc:["'self'"],scriptSrc:["'self'"],styleSrc:["'self'","'unsafe-inline'"],
        imgSrc:["'self'","data:"],connectSrc:["'self'"],fontSrc:["'self'"],objectSrc:["'none'"],
        baseUri:["'self'"],frameAncestors:["'none'"],formAction:["'self'"]
      }},
      referrerPolicy:{policy:'no-referrer'},
      strictTransportSecurity:{maxAge:15552000,includeSubDomains:false}
    }));
    app.use((req,res,next)=>{
      // Health checks may use the provider's private HTTP path, no user information.
      if(req.path==='/api/health'&&req.method==='GET')return next();
      if(req.get('host')!==cloud.host||!req.secure)return res.status(400).json({error:'Utiliza el origen HTTPS oficial del servicio.'});
      next();
    });
    const publicLimit=rateLimit({windowMs:60_000,limit:120,standardHeaders:'draft-7',legacyHeaders:false,message:{error:'Demasiadas solicitudes. Espera un minuto.'}});
    app.use('/api', (req,res,next)=>req.path==='/health'?next():publicLimit(req,res,next));
  }

  app.use(express.json({ limit: '16kb' }));
  if (auth) auth.mount(app);
  else {
    app.get('/api/auth/me', (_, res) => res.set('Cache-Control', 'no-store').json({ enabled: false, user: null }));
    app.use(['/api/auth', '/api/watchlist'], (_, res) => res.status(503).json({ error: 'Configura PostgreSQL y JWT_SECRET para activar las cuentas.' }));
  }
  mountIntegrations(app,{bcrp,marketplace,auth,oauth});
  app.get('/api/health', async (_, res) => {
    try {
      await catalog.health();
      res.json({ status: 'ok', version: '0.6.0', source: 'demo', storage: catalog.storage, ...(cloud?{mode:'public-demo'}:{}) });
    } catch {
      res.status(503).json({ status: 'unavailable', storage: catalog.storage });
    }
  });
  app.get('/api/products', async (req, res) => {
    const { q = '', category = '' } = req.query;
    if (typeof q !== 'string' || typeof category !== 'string' || q.length > 150 || category.length > 80)
      return res.status(400).json({ error: 'Filtro inválido.' });
    try {
      res.json({ source: 'demo', storage: catalog.storage, currency: 'PEN', products: await catalog.search(q, category) });
    } catch {
      res.status(503).json({ error: 'Catálogo no disponible. Revisa la conexión con la base de datos.' });
    }
  });
  app.post('/api/profit', (req, res) => {
    try { res.json(calculateProfit(req.body)); }
    catch (e) { res.status(400).json({ error: e.message }); }
  });
  app.use('/api', (_, res) => res.status(404).json({ error: 'Ruta no encontrada.' }));
  const dist = fileURLToPath(new URL('../../client/dist/', import.meta.url));
  if (existsSync(dist)) {
    app.use(express.static(dist));
    app.get('/{*path}', (_, res) => res.sendFile(dist + 'index.html'));
  }
  app.use((err, req, res, next) => {
    res.status(err.status || 500).json({ error: err.status === 400 ? 'JSON inválido.' : 'Error del servidor.' });
  });
  return app;
}

export const app = createApp();
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const cloud=cloudConfig(process.env);
  let prisma;
  let catalog = demoCatalog;
  if (process.env.DATABASE_URL) {
    const { createDatabase } = await import('./db.js');
    const { createPostgresCatalog } = await import('./postgres-catalog.js');
    prisma = createDatabase(process.env.DATABASE_URL);
    catalog = createPostgresCatalog(prisma);
  }
  const port = Number(process.env.PORT || 3001);
  const secure = process.env.COOKIE_SECURE === 'true';
  const appOrigin=cloud?.origin||process.env.APP_ORIGIN;
  const origins = secure ? [] : ['http://localhost:5173','http://127.0.0.1:5173','http://localhost:' + port,'http://127.0.0.1:' + port];
  if (appOrigin) origins.push(appOrigin);
  const config = oauthConfig({...process.env,APP_ORIGIN:appOrigin});
  const auth = createAuth(prisma, { secret: process.env.JWT_SECRET, secure, origins, oauthCallbacks: Boolean(config),ownerOnly:Boolean(cloud),ownerEmail:cloud?.ownerEmail });
  const oauth = auth ? createMercadoLibreOAuth(prisma,config) : null;
  const host = cloud?'0.0.0.0':(process.env.HOST||'127.0.0.1');
  if(!cloud&&!['127.0.0.1','localhost','::1'].includes(host))throw Error('HOST público exige PUBLIC_DEMO=true y configuración de seguridad.');
  const application=createApp(catalog, auth, {oauth,cloud});
  // HTTPS directo opcional para desarrollo local, con certificados confiables aportados por el usuario.
  const keyPath=process.env.TLS_KEY_PATH, certPath=process.env.TLS_CERT_PATH;
  if(cloud&&(keyPath||certPath))throw Error('Render gestiona TLS; elimina TLS_KEY_PATH y TLS_CERT_PATH en la nube.');
  if(Boolean(keyPath)!==Boolean(certPath)||keyPath&&!secure)throw Error('TLS exige ambos archivos y COOKIE_SECURE=true.');
  let server;
  const started=()=>console.log('MarketRadar API: '+(keyPath?'https':'http')+'://localhost:'+port+' | almacenamiento: '+catalog.storage+' | cuentas: '+(auth?'activadas':'desactivadas')+' | OAuth ML: '+(oauth?'configurado':'desactivado'));
  if(keyPath)server=createHttpsServer({key:readFileSync(keyPath),cert:readFileSync(certPath)},application).listen(port,host,started);
  else server=application.listen(port,host,started);
  if((process.env.ML_CLIENT_ID||process.env.ML_CLIENT_SECRET||process.env.ML_TOKEN_KEY)&&!oauth)console.warn('OAuth ML desactivado: revisa las variables privadas, HTTPS, el usuario autorizado y PostgreSQL.');
  if(process.env.ML_ACCESS_TOKEN)console.warn('ML_ACCESS_TOKEN de v0.4 ya no se utiliza. Elimina esa variable privada.');
  for (const signal of ['SIGINT', 'SIGTERM']) {
    process.once(signal, () => server.close(async () => {
      await prisma?.$disconnect();
      process.exit(0);
    }));
  }
}
