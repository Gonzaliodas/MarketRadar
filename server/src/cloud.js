// Explicit deployment mode. PUBLIC_DEMO=false cannot disable the safeguards on Render.
export const isPublicDemo=env=>env.PUBLIC_DEMO==='true'||env.RENDER==='true'||Boolean(env.RENDER_EXTERNAL_URL);
export function ownerEmailOf(value){
  return typeof value==='string'&&value.trim().length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim())?value.trim().toLowerCase():null;
}
function originOf(value){
  try {
    const u=new URL(value);
    if(u.protocol!=='https:'||u.origin!==value||!u.hostname.includes('.')||u.hostname==='localhost'||/\.localhost$|\.local$|\.test$|\.invalid$|\.example$/.test(u.hostname)||/^\d+\.\d+\.\d+\.\d+$/.test(u.hostname))return null;
    return u.origin;
  }catch{return null}
}
function tlsDatabase(value){
  try{
    const u=new URL(value);
    return ['postgresql:','postgres:'].includes(u.protocol)&&['require','verify-full'].includes(u.searchParams.get('sslmode'))&&
      !['localhost','127.0.0.1','[::1]'].includes(u.hostname)&&u.searchParams.get('sslmode')!=='disable'&&!u.searchParams.has('sslaccept')&&!u.searchParams.has('uselibpqcompat')&&!u.searchParams.has('sslrootcert');
  }catch{return false}
}
export function cloudConfig(env){
  if(!isPublicDemo(env))return null;
  const origin=originOf(env.APP_ORIGIN||env.RENDER_EXTERNAL_URL);
  if(!origin)throw Error('El modo público exige APP_ORIGIN HTTPS válido (o RENDER_EXTERNAL_URL).');
  if(env.COOKIE_SECURE!=='true')throw Error('El modo público exige COOKIE_SECURE=true.');
  if(!/^[0-9a-fA-F]{64}$/.test(env.JWT_SECRET||''))throw Error('El modo público exige JWT_SECRET de 32 bytes en hexadecimal.');
  if(!tlsDatabase(env.DATABASE_URL)||env.DIRECT_URL&&!tlsDatabase(env.DIRECT_URL))throw Error('El modo público exige una base PostgreSQL remota con TLS. No uses la base local.');
  if(env.OWNER_EMAIL&&!ownerEmailOf(env.OWNER_EMAIL))throw Error('OWNER_EMAIL no es un correo válido.');
  // Render terminates TLS at the edge. Do not trust arbitrary proxy chains.
  const proxyHops=env.TRUST_PROXY_HOPS===undefined?1:Number(env.TRUST_PROXY_HOPS);
  if(!Number.isInteger(proxyHops)||proxyHops<1||proxyHops>1)throw Error('El modo público está configurado para un proxy HTTPS de un salto.');
  return {origin,host:new URL(origin).host,ownerEmail:ownerEmailOf(env.OWNER_EMAIL),proxyHops};
}
