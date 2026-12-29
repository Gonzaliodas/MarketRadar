import { IntegrationError, readProviderJson } from './http.js';

const series = 'PD04638PD';
const base = 'https://estadisticas.bcrp.gob.pe/estadisticas/series/api/';
const dayMs = 86_400_000;
const months = { ene:1,jan:1,feb:2,mar:3,abr:4,apr:4,may:5,jun:6,jul:7,ago:8,aug:8,sep:9,set:9,oct:10,nov:11,dic:12,dec:12 };

function parsePeriod(name) {
  const match = /^(\d{1,2})\.([A-Za-z]{3})\.(\d{2}|\d{4})$/.exec(String(name));
  if (!match) return null;
  const d = Number(match[1]), m = months[match[2].toLowerCase()], y = Number(match[3]) + (match[3].length === 2 ? 2000 : 0);
  if (!m || d < 1 || d > 31) return null;
  const date = new Date(Date.UTC(y,m-1,d));
  return date.getUTCMonth() === m-1 && date.getUTCDate() === d ? date.toISOString().slice(0,10) : null;
}
function peruDate(date) {
  const parts = new Intl.DateTimeFormat('en',{timeZone:'America/Lima',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(date);
  const p = Object.fromEntries(parts.map(r=>[r.type,r.value]));
  return p.year+'-'+p.month+'-'+p.day;
}
export function parseBcrpData(payload, today) {
  if (!Array.isArray(payload?.periods)) throw new IntegrationError(502,'Respuesta del BCRP sin observaciones.');
  const rows = payload.periods.flatMap(p => {
    const asOf = parsePeriod(p?.name), raw = p?.values?.[0];
    const rate = (typeof raw === 'number' || typeof raw === 'string' && raw.trim()) ? Number(raw) : NaN;
    return asOf && asOf <= today && Number.isFinite(rate) && rate > 0 ? [{asOf,rate}] : [];
  }).sort((a,b)=>b.asOf.localeCompare(a.asOf));
  if (!rows.length) throw new IntegrationError(503,'No hay una observación válida disponible en el BCRP para el período.');
  return rows[0];
}

// El BCRP puede anexar un aviso PHP después de un objeto JSON completo.
// Nunca interpretamos HTML ni reconstruimos JSON incompleto.
export async function readBcrpPayload(response) {
  const raw = await response.text();
  if (raw.length > 1_000_000) throw Error('Respuesta demasiado grande');
  try { return {payload:JSON.parse(raw),providerWarning:false}; }
  catch {
    const diagnostic=/<br\s*\/?>(?:\s*)<font[^>]*>\s*<table class=['"]xdebug-error xe-notice['"]/i.exec(raw);
    if (!diagnostic) throw Error('Respuesta JSON inválida');
    return {payload:JSON.parse(raw.slice(0,diagnostic.index)),providerWarning:true};
  }
}

export function createBcrpService({ fetchImpl = fetch, now = () => Date.now(), ttl = 15*60_000, staleTtl = 24*60*60_000 } = {}) {
  let cache = null, inflight = null;
  function result(cached, stale) {
    const ageDays = Math.floor((Date.parse(peruDate(new Date(now()))) - Date.parse(cache.data.asOf))/dayMs);
    return { ...cache.data, cached, stale, outdated: ageDays > 7 };
  }
  async function load() {
    const today = peruDate(new Date(now()));
    async function get(days) {
      const start = new Date(Date.parse(today)-days*dayMs).toISOString().slice(0,10);
      const {payload,providerWarning} = await readProviderJson(base+series+'/json/'+start+'/'+today,{fetchImpl,parseJson:readBcrpPayload});
      return {...parseBcrpData(payload,today),providerWarning};
    }
    let observation;
    try { observation=await get(44); }
    catch(e) {
      if(e.status!==502&&e.status!==503)throw e;
      observation=await get(45);
    }
    cache = { timestamp: now(), data: {
      source:'BCRPData', series, base:'USD', quote:'PEN', type:'Venta interbancaria', ...observation,
      fetchedAt:new Date(now()).toISOString(),
    }};
    return result(false,false);
  }
  return {
    async latest() {
      if (cache && now()-cache.timestamp < ttl) return result(true,false);
      if (!inflight) {
        inflight = load().catch(e => {
          if (cache && now()-cache.timestamp <= staleTtl) return result(true,true);
          throw e;
        }).finally(()=>{inflight=null});
      }
      return inflight;
    },
  };
}
