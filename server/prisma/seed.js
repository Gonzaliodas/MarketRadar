import { createDatabase } from '../src/db.js';
import { seedDatabase } from './seed-data.js';
const prisma = createDatabase(process.env.DATABASE_URL);
try {
  await seedDatabase(prisma);
  console.log('Catálogo de demostración guardado en PostgreSQL.');
} finally {
  await prisma.$disconnect();
}
