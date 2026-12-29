import { randomUUID } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { rateLimit } from 'express-rate-limit';
import { hashPassword, verifyPassword, validPassword, dummyHash } from './password.js';
import { ownerEmailOf } from './cloud.js';

const ttlSeconds = 3600;
const publicUser = { id: true, email: true };
const emailOf = value => typeof value === 'string' && value.trim().length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim()) ? value.trim().toLowerCase() : null;
const error = (res, status, message) => res.status(status).json({ error: message });

export function createAuth(prisma, { secret, secure = false, origins = [], oauthCallbacks = false, ownerOnly = false, ownerEmail = null } = {}) {
  if (!prisma || typeof secret !== 'string' || !/^[0-9a-fA-F]{64}$/.test(secret)) return null;
  if(ownerOnly&&!secure)return null;
  const owner=ownerEmailOf(ownerEmail);
  const key = Buffer.from(secret, 'hex');
  const cookieName = secure ? '__Host-mr_session' : 'mr_session';
  const cookieOptions = { httpOnly: true, sameSite: secure && oauthCallbacks ? 'lax' : 'strict', secure, path: '/' };
  const allowedOrigins = new Set(origins);
  const authLimit = rateLimit({
    windowMs: 15 * 60_000,
    limit: 10,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { error: 'Demasiados intentos. Vuelve a intentarlo más tarde.' },
  });
  const ownerLimit=rateLimit({windowMs:15*60_000,limit:25,keyGenerator:()=> 'owner-login',standardHeaders:'draft-7',legacyHeaders:false,message:{error:'Demasiados intentos de acceso. Intenta más tarde.'}});
  let passwordChecks=0;
  const bounded=async(fn)=>{if(passwordChecks>=2)return null;passwordChecks++;try{return await fn()}finally{passwordChecks--}};
  const noCache = (_, res, next) => { res.setHeader('Cache-Control', 'no-store'); next(); };
  function protectWrite(req, res, next) {
    // Cookie de mismo origen + header no simple + lista de orígenes explícita.
    const origin = req.get('Origin');
    if ((ownerOnly && !origin) || (origin && !allowedOrigins.has(origin)) || req.get('Sec-Fetch-Site') === 'cross-site'
        || req.get('X-MarketRadar-Request') !== '1') {
      return error(res, 403, 'Solicitud de origen no autorizado.');
    }
    next();
  }
  function claims(req) {
    try {
      const entry = (req.headers.cookie || '').split(';').map(x => x.trim()).find(x => x.startsWith(cookieName + '='));
      if (!entry || entry.length > 2400) return null;
      const payload = jwt.verify(decodeURIComponent(entry.slice(cookieName.length + 1)), key,
        { algorithms: ['HS256'], issuer: 'marketradar', audience: 'marketradar-web' });
      return typeof payload === 'object' && typeof payload.sub === 'string' && typeof payload.jti === 'string' ? payload : null;
    } catch { return null; }
  }
  async function getSession(req) {
    const payload = claims(req);
    if (!payload) return null;
    const session=await prisma.session.findFirst({
      where: { id: payload.jti, userId: payload.sub, expiresAt: { gt: new Date() } },
      select: { id: true, user: { select: publicUser } },
    });
    return ownerOnly&&(!owner||session?.user.email!==owner)?null:session;
  }
  async function requireUser(req, res, next) {
    try {
      const session = await getSession(req);
      if (!session) return error(res, 401, 'Inicia sesión para continuar.');
      req.account = session.user;
      next();
    } catch { return error(res, 503, 'No se pudo comprobar la sesión.'); }
  }
  async function issueSession(user, res) {
    const id = randomUUID();
    await prisma.$transaction([
      prisma.session.deleteMany({ where: { userId: user.id, expiresAt: { lte: new Date() } } }),
      prisma.session.create({ data: { id, userId: user.id, expiresAt: new Date(Date.now() + ttlSeconds * 1000) } }),
    ]);
    const token = jwt.sign({}, key, {
      algorithm: 'HS256', subject: user.id, jwtid: id, expiresIn: ttlSeconds, issuer: 'marketradar', audience: 'marketradar-web',
    });
    res.cookie(cookieName, token, { ...cookieOptions, maxAge: ttlSeconds * 1000 });
  }
  return {
    getSession,
    protectWrite,
    mount(app) {
      app.use('/api/auth', noCache);
      app.use('/api/watchlist', noCache);
      app.get('/api/auth/me', async (req, res) => {
        try { res.json({ enabled: true, user: (await getSession(req))?.user ?? null, registrationAllowed:!ownerOnly, ...(ownerOnly?{ownerOnly:true}:{}) }); }
        catch { error(res, 503, 'No se pudo comprobar la sesión.'); }
      });
      app.post('/api/auth/register', protectWrite, authLimit, async (req, res) => {
        if(ownerOnly)return error(res,403,'El registro público está deshabilitado. Usa MarketRadar como invitado.');
        const email = emailOf(req.body?.email);
        const password = req.body?.password;
        if (!req.is('application/json') || !email || !validPassword(password)) return error(res, 400, 'Usa un correo válido y una contraseña de 12 a 128 caracteres.');
        try {
          const passwordHash = await hashPassword(password);
          const user = await prisma.user.create({ data: { email, passwordHash }, select: publicUser });
          await issueSession(user, res);
          res.status(201).json({ user });
        } catch (e) {
          if (e?.code === 'P2002') return error(res, 409, 'No se pudo crear una cuenta con ese correo.');
          error(res, 503, 'No se pudo crear la cuenta; revisa la conexión.');
        }
      });
      app.post('/api/auth/login', protectWrite, authLimit, ...(ownerOnly?[ownerLimit]:[]), async (req, res) => {
        const email = emailOf(req.body?.email);
        const password = req.body?.password;
        if (!req.is('application/json') || !email || typeof password !== 'string' || password.length > 128 || Buffer.byteLength(password) > 512)
          return error(res, 400, 'Datos de acceso inválidos.');
        try {
          const record = ownerOnly&&(!owner||email!==owner)?null:await prisma.user.findUnique({ where: { email }, select: { ...publicUser, passwordHash: true } });
          const ok = await bounded(()=>verifyPassword(password, record?.passwordHash ?? dummyHash));
          if(ok===null)return error(res,429,'Hay demasiados accesos simultáneos. Intenta más tarde.');
          if (!record || !ok) return error(res, 401, 'Correo o contraseña incorrectos.');
          const user = { id: record.id, email: record.email };
          await issueSession(user, res);
          res.json({ user });
        } catch { error(res, 503, 'No se pudo iniciar sesión.'); }
      });
      app.post('/api/auth/logout', protectWrite, async (req, res) => {
        try {
          const payload = claims(req);
          if (payload) await prisma.session.deleteMany({ where: { id: payload.jti, userId: payload.sub } });
          res.clearCookie(cookieName, cookieOptions);
          res.json({ ok: true });
        } catch { error(res, 503, 'No se pudo cerrar la sesión.'); }
      });
      app.get('/api/watchlist', requireUser, async (req, res) => {
        try {
          const rows = await prisma.watchedProduct.findMany({ where: { userId: req.account.id }, select: { productId: true }, orderBy: { createdAt: 'desc' } });
          res.json({ productIds: rows.map(row => row.productId) });
        } catch { error(res, 503, 'No se pudieron cargar los favoritos.'); }
      });
      app.put('/api/watchlist/:productId', protectWrite, requireUser, async (req, res) => {
        const productId = req.params.productId;
        if (typeof productId !== 'string' || productId.length > 100) return error(res, 400, 'Producto inválido.');
        try {
          const product = await prisma.product.findUnique({ where: { id: productId }, select: { id: true } });
          if (!product) return error(res, 404, 'Producto no encontrado.');
          await prisma.watchedProduct.upsert({
            where: { userId_productId: { userId: req.account.id, productId } },
            create: { userId: req.account.id, productId }, update: {},
          });
          res.json({ saved: true });
        } catch { error(res, 503, 'No se pudo guardar el producto.'); }
      });
      app.delete('/api/watchlist/:productId', protectWrite, requireUser, async (req, res) => {
        const productId = req.params.productId;
        if (typeof productId !== 'string' || productId.length > 100) return error(res, 400, 'Producto inválido.');
        try {
          await prisma.watchedProduct.deleteMany({ where: { userId: req.account.id, productId } });
          res.json({ saved: false });
        } catch { error(res, 503, 'No se pudo quitar el producto.'); }
      });
    },
  };
}
