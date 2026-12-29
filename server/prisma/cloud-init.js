import { fileURLToPath } from 'node:url';
import { createDatabase } from '../src/db.js';
import { cloudConfig } from '../src/cloud.js';
import { seedDatabase } from './seed-data.js';
import { hashPassword, validPassword } from '../src/password.js';

export async function bootstrapOwner(prisma,email,password) {
  if(!email||!password)return false;
  if(!validPassword(password)||password.length<16)throw Error('OWNER_INITIAL_PASSWORD exige de 16 a 128 caracteres.');
  // The first operator account is provisioned once; subsequent starts never reset its password.
  const exists=await prisma.user.findUnique({where:{email},select:{id:true}});
  if(exists)return false;
  const passwordHash=await hashPassword(password);
  await prisma.user.upsert({where:{email},create:{email,passwordHash},update:{},select:{id:true}});
  return true;
}
async function init(){
  const cfg=cloudConfig(process.env);
  if(!cfg)throw Error('cloud:init solo funciona con PUBLIC_DEMO=true.');
  const prisma=createDatabase(process.env.DATABASE_URL);
  try{
    // Idempotent demo data; no personal data transferred, no destructive schema changes.
    const demoCount=await prisma.priceObservation.count({where:{listing:{source:'demo'}}});
    if(demoCount<245)await seedDatabase(prisma,{fillOnly:true});
    await bootstrapOwner(prisma,cfg.ownerEmail,process.env.OWNER_INITIAL_PASSWORD);
    console.log('Datos ficticios inicializados. La cuenta del propietario se configura de forma privada.');
  }finally{await prisma.$disconnect()}
}
if(process.argv[1]&&fileURLToPath(import.meta.url)===process.argv[1]){
  try{await init()}catch{console.error('No se pudo inicializar el modo público. Revisa el estado de la base y las variables privadas.');process.exitCode=1}
}
