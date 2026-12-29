import { IntegrationError, readProviderJson } from './http.js';
const BASE = 'https://api.mercadolibre.com';
const SITE = 'MPE';
const clean = (v, max=250) => typeof v==='string' ? v.slice(0,max) : '';
const productId = value => typeof value === 'string' && /^MPE[A-Z0-9-]{1,40}$/.test(value);

export function createMercadoLibreService({ token, allowedUserId, expectedSellerId, fetchImpl=fetch } = {}) {
  const configured = typeof token==='string' && token.length>=20 && token.length<=3000 && !/[\r\n]/.test(token)
    && typeof allowedUserId==='string' && /^[a-zA-Z0-9_-]{10,100}$/.test(allowedUserId);
  const permitted = user => Boolean(configured && user && user.id===allowedUserId);
  async function get(path, params={}) {
    const url = new URL(path, BASE);
    for(const [k,v] of Object.entries(params))url.searchParams.set(k,String(v));
    return readProviderJson(url,{fetchImpl,token});
  }
  return {
    configured:Boolean(configured), permitted,
    async search(query) {
      if(typeof query!=='string'||query.trim().length<2||query.trim().length>120) throw new IntegrationError(400,'Escribe entre 2 y 120 caracteres.');
      const q=query.trim();
      const search = /^\d{8,14}$/.test(q)?{product_identifier:q}:{q};
      const payload=await get('/products/search',{site_id:SITE,status:'active',limit:20,...search});
      if(!Array.isArray(payload?.results))throw new IntegrationError(502,'Mercado Libre devolvió un catálogo sin resultados válidos.');
      const products=payload.results.filter(r=>productId(r?.id)&&clean(r?.name||r?.title)).slice(0,20).map(r=>({
        id:r.id, name:clean(r.name||r.title), domain:clean(r.domain_id,100), status:clean(r.status,30),
      }));
      return {source:'Mercado Libre',site:SITE,products,fetchedAt:new Date().toISOString()};
    },
    async listings() {
      const me=await get('/users/me');
      const id=String(me?.id??'');
      if(!/^\d{1,20}$/.test(id)||me?.site_id!==SITE||(expectedSellerId&&id!==expectedSellerId))throw new IntegrationError(403,'El token debe pertenecer a una cuenta de vendedor del sitio Perú (MPE).');
      const list=await get('/users/'+id+'/items/search',{status:'active',limit:20});
      if(!Array.isArray(list?.results))throw new IntegrationError(502,'Mercado Libre no devolvió el listado de publicaciones esperado.');
      const ids=list.results.filter(x=>typeof x==='string'&&/^MPE\d{1,20}$/.test(x)).slice(0,20);
      if(!ids.length)return {source:'Mercado Libre',site:SITE,items:[],total:Number.isSafeInteger(list.paging?.total)?list.paging.total:0,fetchedAt:new Date().toISOString(),partial:false};
      const rows=await get('/items/bulk',{ids:ids.join(','),attributes:'body.id,body.title,body.price,body.currency_id,body.status,body.category_id'});
      if(!Array.isArray(rows))throw new IntegrationError(502,'Mercado Libre no devolvió los detalles esperados.');
      const items=rows.flatMap(r=>{
        const b=r?.body;
        const price=typeof b?.price==='number'?b.price:typeof b?.price==='string'&&b.price.trim()?Number(b.price):NaN;
        return Number(r?.status_code??r?.code)===200 && ids.includes(b?.id??r?.id) && b?.currency_id==='PEN'
          && Number.isFinite(price)&&price>=0 && clean(b?.title)
          ? [{id:b.id??r.id,title:clean(b.title),price,currency:'PEN',status:clean(b.status,30),category:clean(b.category_id,50)}] : [];
      });
      return {source:'Mercado Libre',site:SITE,items,total:Number.isSafeInteger(list.paging?.total)?list.paging.total:ids.length,fetchedAt:new Date().toISOString(),partial:items.length!==ids.length};
    },
  };
}
