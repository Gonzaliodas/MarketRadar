import { cloudConfig } from '../src/cloud.js';
if(!cloudConfig(process.env)) throw Error('Para start:cloud activa PUBLIC_DEMO=true.');
console.log('Configuración de demostración pública validada.');
