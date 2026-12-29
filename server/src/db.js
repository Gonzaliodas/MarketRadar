import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@prisma/client';

// Limit pool size in the small demo instance. The CLI uses DIRECT_URL for migrations.
export function createDatabase(url) {
  if(typeof url!=='string'||!url)throw Error('DATABASE_URL falta.');
  const adapter=new PrismaPg({connectionString:url,max:5,connectionTimeoutMillis:15000,idleTimeoutMillis:10000,allowExitOnIdle:true},{schema:'public'});
  return new PrismaClient({adapter});
}
