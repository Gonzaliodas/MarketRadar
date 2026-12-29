export function calculateProfit(input){
 const {price,cost,shipping,commissionPercent}=input ?? {};
 for(const [key,value] of Object.entries({price,cost,shipping,commissionPercent})){
   if(typeof value!=='number'||!Number.isFinite(value)||value<0||value>1e9) throw new Error('Valor inválido: '+key);
 }
 if(commissionPercent>100) throw new Error('La comisión no puede superar el 100%.');
 const round=n=>Math.round((n+Number.EPSILON)*100)/100;
 const commission=round(price*commissionPercent/100);
 const profit=round(price-cost-shipping-commission);
 return {commission,profit,margin:price>0?round(profit/price*100):0,totalCost:round(cost+shipping+commission)};
}
