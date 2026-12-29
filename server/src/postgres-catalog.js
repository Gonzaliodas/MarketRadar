// Repositorio de PostgreSQL. No conoce Express ni la interfaz React.
const supportedListings = { source: 'demo', currency: 'PEN', active: true };

// Devuelve la misma estructura que el catálogo en memoria.
export function summarizeProduct(product) {
  const prices = product.listings.map(l => Number(l.currentPrice));
  if (!prices.length) return null;
  const dailyMinimum = new Map();
  for (const listing of product.listings) {
    for (const observation of listing.observations) {
      const day = observation.observedAt.toISOString().slice(0, 10);
      const price = Number(observation.price);
      dailyMinimum.set(day, Math.min(dailyMinimum.get(day) ?? Infinity, price));
    }
  }
  return {
    id: product.id,
    name: product.name,
    category: product.category.name,
    low: Math.min(...prices),
    high: Math.max(...prices),
    offers: prices.length,
    history: [...dailyMinimum.entries()].sort(([a], [b]) => a.localeCompare(b))
      .slice(-7).map(([, price]) => price),
  };
}

export function createPostgresCatalog(prisma) {
  return {
    storage: 'postgresql',
    async health() {
      await prisma.$queryRaw`SELECT 1`;
    },
    async search(q = '', category = '') {
      const query = q.trim().replace(/[\\%_]/g, '\\$&');
      const results = await prisma.product.findMany({
        where: {
          ...(query ? { name: { contains: query, mode: 'insensitive' } } : {}),
          ...(category ? { category: { name: category } } : {}),
          listings: { some: supportedListings },
        },
        orderBy: { id: 'asc' },
        select: {
          id: true, name: true,
          category: { select: { name: true } },
          listings: {
            where: supportedListings,
            select: {
              currentPrice: true,
              observations: {
                orderBy: { observedAt: 'desc' },
                take: 7,
                select: { price: true, observedAt: true },
              },
            },
          },
        },
      });
      return results.map(summarizeProduct).filter(Boolean);
    },
  };
}
