import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/index.js';
import { createPostgresCatalog, summarizeProduct } from '../src/postgres-catalog.js';
import { products } from '../src/catalog.js';

test('resumen: mínimos diarios, rango de precios y orden cronológico', () => {
  const row = {
    id: 'p', name: 'Producto', category: { name: 'Hogar' },
    listings: [
      { currentPrice: '20.00', observations: [{ price: '22.00', observedAt: new Date('2026-12-29') }, { price: '25.00', observedAt: new Date('2026-12-28') }] },
      { currentPrice: '30.00', observations: [{ price: '30.00', observedAt: new Date('2026-12-29') }] },
    ],
  };
  assert.deepEqual(summarizeProduct(row), { id: 'p', name: 'Producto', category: 'Hogar', low: 20, high: 30, offers: 2, history: [25, 22] });
});

test('API señala almacenamiento no disponible y no cambia a modo demo en memoria', async () => {
  const offline = { storage: 'postgresql', async health() { throw Error('offline'); }, async search() { throw Error('offline'); } };
  const server = createApp(offline).listen(0);
  await new Promise(r => server.once('listening', r));
  try {
    const url = 'http://127.0.0.1:' + server.address().port;
    assert.equal((await fetch(url + '/api/health')).status, 503);
    const failed = await fetch(url + '/api/products');
    assert.equal(failed.status, 503);
    assert.ok((await failed.json()).error);
  } finally { await new Promise(r => server.close(r)); }
});

test('PostgreSQL: seed, relaciones, persistencia y consulta HTTP', { skip: !process.env.TEST_DATABASE_URL }, async () => {
  // Usar exclusivamente una base de datos temporal de pruebas, ya migrada.
  const { createDatabase } = await import('../src/db.js');
  const { seedDatabase } = await import('../prisma/seed-data.js');
  const prisma = createDatabase(process.env.TEST_DATABASE_URL);
  let server;
  try {
    await seedDatabase(prisma);
    await seedDatabase(prisma);
    assert.equal(await prisma.category.count(), 3);
    assert.equal(await prisma.product.count(), 6);
    assert.equal(await prisma.listing.count(), 35);
    assert.equal(await prisma.priceObservation.count(), 245);
    const catalog = createPostgresCatalog(prisma);
    await catalog.health();
    assert.deepEqual(await catalog.search(), products);
    assert.equal((await catalog.search('TECLADO','Tecnología')).length,1);
    assert.equal((await catalog.search('%')).length,0);
    assert.equal((await catalog.search('teclado','Hogar')).length,0);
    const offer = await prisma.listing.findFirstOrThrow({where: {productId: 'demo-001'}, orderBy: {currentPrice: 'asc'}});
    await assert.rejects(prisma.listing.update({where: {id: offer.id},data: {currentPrice: -1}}));
    await prisma.listing.update({where: {id: offer.id}, data: {currentPrice: '119.90'}});
    // La modificación en BD debe verse en una consulta nueva, no sólo en memoria.
    const changed = await catalog.search('teclado');
    assert.equal(changed[0].low, 119.9);
    server = createApp(catalog).listen(0);
    await new Promise(r => server.once('listening', r));
    const response=await fetch('http://127.0.0.1:'+server.address().port+'/api/products?q=teclado');
    assert.equal(response.status,200);
    const json=await response.json();
    assert.equal(json.storage,'postgresql');
    assert.equal(json.source,'demo');
    assert.equal(json.products[0].low,119.9);
    await prisma.listing.update({where: {id: offer.id}, data: {currentPrice: offer.currentPrice}});
  } finally {
    if(server) await new Promise(r=>server.close(r));
    await prisma.$disconnect();
  }
});
