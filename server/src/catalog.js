// Datos ilustrativos, no precios extraídos de una tienda.
export const products = [
{id:'demo-001',name:'Teclado mecánico inalámbrico',category:'Tecnología',low:139.90,high:199.90,offers:8,history:[189,179,179,169,159,149,139.9]},
{id:'demo-002',name:'Lámpara LED de escritorio',category:'Hogar',low:39.90,high:69.90,offers:5,history:[49,49,45,42,42,39,39.9]},
{id:'demo-003',name:'Organizador de escritorio',category:'Hogar',low:29.90,high:49.90,offers:6,history:[32,32,33,34,33,31,29.9]},
{id:'demo-004',name:'Audífonos Bluetooth',category:'Tecnología',low:79.90,high:129.90,offers:9,history:[99,99,95,89,85,85,79.9]},
{id:'demo-005',name:'Kit de bloques de construcción',category:'Juguetes',low:49.90,high:89.90,offers:4,history:[59,59,65,59,55,55,49.9]},
{id:'demo-006',name:'Espejo decorativo',category:'Hogar',low:89.90,high:149.90,offers:3,history:[110,105,105,105,99,95,89.9]}
];
export function searchProducts(q='',category=''){
 const query=q.trim().toLocaleLowerCase('es');
 return products.filter(p=>(!query||p.name.toLocaleLowerCase('es').includes(query))&&(!category||p.category===category));
}
