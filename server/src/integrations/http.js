export class IntegrationError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

export async function readProviderJson(url, { fetchImpl = fetch, token, timeout = 9000, parseJson = r => r.json() } = {}) {
  let response;
  try {
    response = await fetchImpl(url, {
      method: 'GET',
      headers: { Accept: 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
      redirect: 'error',
      signal: AbortSignal.timeout(timeout),
    });
  } catch {
    throw new IntegrationError(502, 'No se pudo conectar con el proveedor externo. Inténtalo más tarde.');
  }
  if (!response.ok) {
    if (response.status === 401) throw new IntegrationError(502, 'La credencial del proveedor no es válida o ha caducado.');
    if (response.status === 403) throw new IntegrationError(502, 'El proveedor no concedió permiso para esta consulta.');
    if (response.status === 429) throw new IntegrationError(429, 'El proveedor alcanzó su límite de consultas. Espera y vuelve a intentar.');
    throw new IntegrationError(502, 'El proveedor no pudo completar la consulta.');
  }
  try { return await parseJson(response); }
  catch { throw new IntegrationError(502, 'El proveedor devolvió una respuesta no válida.'); }
}
