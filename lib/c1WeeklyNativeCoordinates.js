// Exact accepted native_finance_v2.cjs scaleSignal/PRICE_FIELDS transport.
// Coordinate changes preserve dimensionless public research factors.
const PRICE_FIELDS=['price','currentPrice','lastPrice','close','previousClose','priceAvg50','priceAvg200'];
export function c1WeeklyScaleSignal(signal,factor){
 if(!signal||typeof signal!=='object')return signal;
 const out={...signal};for(const field of PRICE_FIELDS)if(Number.isFinite(out[field]))out[field]*=factor;
 if(Number.isFinite(out.volume))out.volume/=factor;if(Number.isFinite(out.avgVolume))out.avgVolume/=factor;
 if(out.riskPlan){out.riskPlan={...out.riskPlan};for(const key of Object.keys(out.riskPlan))if(/price|stop|target|atr/i.test(key)&&!/pct|percent|distancePct/i.test(key)&&Number.isFinite(out.riskPlan[key]))out.riskPlan[key]*=factor;}
 return out;
}
