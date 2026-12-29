import { randomBytes, createHash, createCipheriv, createDecipheriv } from 'node:crypto';
import { IntegrationError, readProviderJson } from './http.js';
import { createMercadoLibreService } from './mercadolibre.js';
const API='https://api.mercadolibre.com';
const AUTH='https://auth.mercadolibre.com.pe/authorization';
const CALLBACK='/api/integrations/mercadolibre/callback';
const sha256=value=>createHash('sha256').update(value).digest();
const opaque=()=>randomBytes(32).toString('base64url');
const validSecret=s=>typeof s==='string'&&s.length>=8&&s.length<=3000&&!/[\r\n\x00]/.test(s);
const validToken=s=>validSecret(s)&&s.length>=20;
const validId=s=>typeof s==='string'&&/^\d{1,20}$/.test(s);
const statePattern=/^[A-Za-z0-9_-]{43}$/;
const denied=()=>new IntegrationError(403,'Esta cuenta no tiene permiso para vincular Mercado Libre.');
const reconnect=()=>new IntegrationError(409,'La autorización ya no es válida. Vuelve a conectar Mercado Libre.');

export function oauthConfig(env) {
  if(!env.ML_CLIENT_ID&&!env.ML_CLIENT_SECRET&&!env.ML_TOKEN_KEY)return null;
  let origin;
  try{const u=new URL(env.APP_ORIGIN);if(u.protocol==='https:'&&u.origin===env.APP_ORIGIN)origin=u.origin}catch{}
  if(!origin||env.COOKIE_SECURE!=='true'||!validId(env.ML_CLIENT_ID)||!validSecret(env.ML_CLIENT_SECRET)||
    !/^[a-fA-F0-9]{64}$/.test(env.ML_TOKEN_KEY||'')||!/^[\w-]{10,100}$/.test(env.ML_ALLOWED_USER_ID||'')||
    env.ML_TOKEN_KEY.toLowerCase()===(env.JWT_SECRET||'').toLowerCase())return null;
  return {clientId:env.ML_CLIENT_ID,clientSecret:env.ML_CLIENT_SECRET,tokenKey:env.ML_TOKEN_KEY,ownerId:env.ML_ALLOWED_USER_ID,origin,redirectUri:origin+CALLBACK,pkce:env.ML_PKCE==='true'};
}
export function createVault(keyHex) {
  if(!/^[0-9a-fA-F]{64}$/.test(keyHex))throw Error('Invalid encryption key');
  const key=Buffer.from(keyHex,'hex');
  return {
    seal(value,aad) {
      const iv=randomBytes(12),c=createCipheriv('aes-256-gcm',key,iv);
      c.setAAD(Buffer.from(aad));
      const encrypted=Buffer.concat([c.update(value,'utf8'),c.final()]);
      return ['v1',iv.toString('base64url'),c.getAuthTag().toString('base64url'),encrypted.toString('base64url')].join('.');
    },
    open(value,aad) {
      const [v,iv,tag,cipher,...extra]=String(value).split('.');
      if(v!=='v1'||!iv||!tag||!cipher||extra.length||Buffer.from(iv,'base64url').length!==12||Buffer.from(tag,'base64url').length!==16)throw Error('Invalid ciphertext');
      const d=createDecipheriv('aes-256-gcm',key,Buffer.from(iv,'base64url'));
      d.setAAD(Buffer.from(aad));d.setAuthTag(Buffer.from(tag,'base64url'));
      return Buffer.concat([d.update(Buffer.from(cipher,'base64url')),d.final()]).toString('utf8');
    }
  };
}
export function makeAuthorization(config,state,verifier) {
  const url=new URL(AUTH);
  for(const [k,v] of Object.entries({response_type:'code',client_id:config.clientId,redirect_uri:config.redirectUri,state}))url.searchParams.set(k,v);
  if(config.pkce){url.searchParams.set('code_challenge',sha256(verifier).toString('base64url'));url.searchParams.set('code_challenge_method','S256')}
  return url.toString();
}

class GrantError extends IntegrationError {}
export async function exchangeToken(config,params,fetchImpl=fetch) {
  const body=new URLSearchParams({client_id:config.clientId,client_secret:config.clientSecret,...params});
  let response,data;
  try {
    response=await fetchImpl(API+'/oauth/token',{method:'POST',headers:{Accept:'application/json','Content-Type':'application/x-www-form-urlencoded'},body,redirect:'error',signal:AbortSignal.timeout(9000)});
    data=await response.json();
  } catch {throw new IntegrationError(502,'Mercado Libre no respondió al intercambio de autorización. Intenta conectar de nuevo.')}
  if(!response.ok){
    if(data?.error==='invalid_grant')throw new GrantError(409,'La autorización caducó o ya fue utilizada. Vuelve a conectar.');
    if(response.status===429)throw new IntegrationError(429,'Mercado Libre limitó las solicitudes. Intenta más tarde.');
    throw new IntegrationError(502,'Mercado Libre rechazó la autorización. Revisa la configuración de la aplicación.');
  }
  const sellerId=String(data?.user_id??''),expires=Number(data?.expires_in);
  if(!validToken(data?.access_token)||!validToken(data?.refresh_token)||String(data?.token_type||'').toLowerCase()!=='bearer'||
      !validId(sellerId)||!Number.isSafeInteger(expires)||expires<1||expires>86400)
    throw new IntegrationError(502,'El proveedor no devolvió los tokens esperados. Comprueba el permiso offline_access y vuelve a conectar.');
  return {access:data.access_token,refresh:data.refresh_token,sellerId,expires};
}

export function createMercadoLibreOAuth(prisma,config,{fetchImpl=fetch,now=()=>Date.now()}={}) {
  if(!prisma||!config)return null;
  const vault=createVault(config.tokenKey);
  const permitted=user=>user?.id===config.ownerId;
  const aad=(id,seller,type)=>'ml:'+id+':'+seller+':'+type;
  const active=()=>new Date(now());
  async function locked(user,fn) {
    if(!permitted(user))throw denied();
    // Serializa la autorización, desconexión y renovación de un propietario incluso entre procesos.
    return prisma.$transaction(async tx=>{
      const rows=await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${user.id} FOR UPDATE`;
      if(!rows.length)throw denied();
      return fn(tx);
    },{maxWait:10000,timeout:26000});
  }
  async function sessionAlive(tx,session) {
    if(!session||!permitted(session.user))return false;
    return Boolean(await tx.session.findFirst({where:{id:session.id,userId:session.user.id,expiresAt:{gt:active()}},select:{id:true}}));
  }
  function publicConnection(c){
    return {state:c.needsReauth?'reauthorize':'connected',nickname:c.nickname,sellerId:c.sellerId,expiresAt:c.expiresAt.toISOString(),connectedAt:c.connectedAt.toISOString()};
  }
  return {
    permitted,
    origin:config.origin,
    async status(user){
      if(!permitted(user))throw denied();
      const c=await prisma.mercadoLibreConnection.findUnique({where:{userId:user.id}});
      return c?publicConnection(c):{state:'ready'};
    },
    async begin(session){
      return locked(session.user,async tx=>{
        if(!await sessionAlive(tx,session))throw new IntegrationError(401,'Inicia sesión de nuevo.');
        const state=opaque(),hash=sha256(state).toString('hex'),verifier=opaque();
        // Solo un intento vigente del propietario. Un segundo intento invalida al anterior.
        await tx.mercadoLibreAttempt.deleteMany({where:{OR:[{expiresAt:{lte:active()}},{session:{userId:session.user.id}}]}});
        await tx.mercadoLibreAttempt.create({data:{stateHash:hash,sessionId:session.id,verifierCipher:vault.seal(verifier,'attempt:'+hash),expiresAt:new Date(now()+10*60_000)}});
        return makeAuthorization(config,state,verifier);
      });
    },
    async complete(session,{state,code,error}){
      if(!session||!permitted(session.user)||typeof state!=='string'||!statePattern.test(state))return 'invalid';
      const hash=sha256(state).toString('hex');
      return locked(session.user,async tx=>{
        if(!await sessionAlive(tx,session))return 'invalid';
        const a=await tx.mercadoLibreAttempt.findFirst({where:{stateHash:hash,sessionId:session.id,expiresAt:{gt:active()}}});
        if(!a)return 'invalid';
        await tx.mercadoLibreAttempt.delete({where:{stateHash:hash}});
        if(error)return 'cancelled';
        if(typeof code!=='string'||code.length<3||code.length>1024||/[\r\n]/.test(code))return 'invalid';
        try{
          const verifier=vault.open(a.verifierCipher,'attempt:'+hash);
          const params={grant_type:'authorization_code',code,redirect_uri:config.redirectUri,...(config.pkce?{code_verifier:verifier}:{})};
          const tokens=await exchangeToken(config,params,fetchImpl);
          const me=await readProviderJson(API+'/users/me',{fetchImpl,token:tokens.access});
          if(String(me?.id??'')!==tokens.sellerId||me?.site_id!=='MPE')return 'wrong_site';
          if(!await sessionAlive(tx,session))return 'invalid';
          const info={sellerId:tokens.sellerId,nickname:typeof me.nickname==='string'?me.nickname.slice(0,150):'Cuenta de Mercado Libre',
            accessCipher:vault.seal(tokens.access,aad(session.user.id,tokens.sellerId,'access')),refreshCipher:vault.seal(tokens.refresh,aad(session.user.id,tokens.sellerId,'refresh')),
            expiresAt:new Date(now()+tokens.expires*1000),connectedAt:active(),needsReauth:false};
          await tx.mercadoLibreConnection.upsert({where:{userId:session.user.id},create:{userId:session.user.id,...info},update:info});
          return 'connected';
        }catch{return 'failed'} // La tentativa consumida se confirma aun si el proveedor falla.
      });
    },
    async disconnect(user){
      return locked(user,async tx=>{
        await tx.mercadoLibreAttempt.deleteMany({where:{session:{userId:user.id}}});
        await tx.mercadoLibreConnection.deleteMany({where:{userId:user.id}});
      });
    },
    async access(user){
      const result=await locked(user,async tx=>{
        const c=await tx.mercadoLibreConnection.findUnique({where:{userId:user.id}});
        if(!c||c.needsReauth)return {error:reconnect()};
        try {
          if(c.expiresAt.getTime()>now()+60_000)return {token:vault.open(c.accessCipher,aad(user.id,c.sellerId,'access')),seller:c.sellerId};
          const refresh=vault.open(c.refreshCipher,aad(user.id,c.sellerId,'refresh'));
          const tokens=await exchangeToken(config,{grant_type:'refresh_token',refresh_token:refresh},fetchImpl);
          if(tokens.sellerId!==c.sellerId)throw new GrantError(409,'La cuenta vinculada cambió. Vuelve a conectar.');
          await tx.mercadoLibreConnection.update({where:{userId:user.id},data:{accessCipher:vault.seal(tokens.access,aad(user.id,c.sellerId,'access')),refreshCipher:vault.seal(tokens.refresh,aad(user.id,c.sellerId,'refresh')),expiresAt:new Date(now()+tokens.expires*1000)}});
          return {token:tokens.access,seller:c.sellerId};
        }catch(e){
          if(e instanceof GrantError||!(e instanceof IntegrationError)){
            await tx.mercadoLibreConnection.update({where:{userId:user.id},data:{needsReauth:true}});
            return {error:reconnect()};
          }
          return {error:e};
        }
      });
      if(result.error)throw result.error;
      return createMercadoLibreService({token:result.token,allowedUserId:user.id,expectedSellerId:result.seller,fetchImpl});
    }
  };
}
