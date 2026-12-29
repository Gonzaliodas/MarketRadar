import { products } from '../src/catalog.js';

// Los datos son ficticios y las fechas son una serie histórica de ejemplo.
// Upsert permite ejecutar el seed varias veces sin duplicar registros.
const categories = {'Tecnología': 'tecnologia', 'Hogar': 'hogar', 'Juguetes': 'juguetes'};
const round = n => Math.round(n * 100) / 100;

export async function seedDatabase(prisma, { fillOnly = false } = {}) {
  for (const product of products) {
    await prisma.$transaction(async tx => {
      const category = await tx.category.upsert({
        where: { slug: categories[product.category] },
        create: { slug: categories[product.category], name: product.category },
        update: { name: product.category },
      });
      await tx.product.upsert({
        where: { id: product.id },
        create: { id: product.id, name: product.name, categoryId: category.id },
        update: { name: product.name, categoryId: category.id },
      });
      for (let i = 0; i < product.offers; i++) {
        const spread = product.offers > 1 ? (product.high - product.low) * i / (product.offers - 1) : 0;
        const externalId = product.id + '-offer-' + (i + 1);
        const data = {
          productId: product.id,
          title: product.name,
          seller: 'Vendedor demo ' + (i + 1),
          currency: 'PEN',
          currentPrice: round(product.low + spread),
          active: true,
        };
        const listing = await tx.listing.upsert({
          where: { source_externalId: { source: 'demo', externalId } },
          create: { ...data, source: 'demo', externalId },
          update: data,
        });
        if (fillOnly) {
          await tx.priceObservation.createMany({ data: product.history.map((base, j) => ({ listingId: listing.id, observedAt: new Date(Date.UTC(2026, 11, 23 + j, 12)), price: round(base + spread) })), skipDuplicates: true });
          continue;
        }
        for (let j = 0; j < product.history.length; j++) {
          const observedAt = new Date(Date.UTC(2026, 11, 23 + j, 12));
          const price = round(product.history[j] + spread);
          await tx.priceObservation.upsert({
            where: { listingId_observedAt: { listingId: listing.id, observedAt } },
            create: { listingId: listing.id, observedAt, price },
            update: { price },
          });
        }
      }
    }, { maxWait: 20000, timeout: 60000 });
  }
}
