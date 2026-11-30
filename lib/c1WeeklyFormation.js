// Source: accepted year_formation.py formation_bounds/formation_facts.
// Price levels, genuine exchange ordinals, eleven strictly completed months.
import {createHash} from 'node:crypto';
import {isUsMarketSessionDay} from './marketSession';
const finite=value=>typeof value==='number'&&Number.isFinite(value);
const sha=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const lowerBound=(dates,value)=>{let a=0,b=dates.length;while(a<b){const m=(a+b)>>>1;if(dates[m]<value)a=m+1;else b=m;}return a;};

export function c1WeeklyFormationBounds(sourceDate,dates){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(sourceDate||'')||!dates.includes(sourceDate)||
  dates.some((d,i)=>!isUsMarketSessionDay(d)||i&&d<=dates[i-1]))throw new Error('Genuine exact source date/calendar required');
 const [year,month]=sourceDate.slice(0,7).split('-').map(Number),number=year*12+month-1-11;
 const first=String(Math.floor(number/12)).padStart(4,'0')+'-'+String(number%12+1).padStart(2,'0')+'-01',stop=sourceDate.slice(0,7)+'-01';
 const start=lowerBound(dates,first),end=lowerBound(dates,stop);
 return {sourceDate,month:sourceDate.slice(0,7),calendarFrom:first,calendarStopExclusive:stop,startIndex:start,endExclusive:end,priorIndex:start-1,expectedObservations:end-start,
  firstFormationDate:start<end?dates[start]:null,lastFormationDate:start<end?dates[end-1]:null,priorDate:start>0?dates[start-1]:null};
}

export function c1WeeklyFormationFacts({symbol,bounds,dates,bars,qualified}={}){
 if(typeof qualified!=='function')throw new Error('Original per-observation source qualification required');
 const base={symbol,month:bounds.month,available:false,formationReturn:null,rSquared:null,reason:null,bounds,
  observedCount:0,qualifiedCount:0,priorClose:null,lastFormationClose:null,coordinate:'EXACT_C1_PREPARED_COMPILER_ADJUSTED_CLOSE',priceLevelsNotLogarithms:true,sourceOrdinalsNotCompressed:true};
 const unknown=reason=>({...base,reason}),{startIndex:a,endExclusive:b,priorIndex:prior}=bounds;
 if(!Array.isArray(bars))return unknown('symbol-outside-qualified-formation-panel');
 if(prior<0||a>=b||b>dates.length)return unknown('formation-endpoints-or-prior-close-unavailable');
 if(b-a<200)return unknown('fewer-than-200-formation-observations');
 const byDate=new Map();for(const row of bars){if(byDate.has(row.date))throw new Error('Duplicate formation source date');byDate.set(row.date,row);}
 const rows=dates.slice(a,b).map(date=>byDate.get(date)),prices=rows.map(row=>row?.close);
 base.observedCount=prices.filter(p=>finite(p)&&p>0).length;
 base.qualifiedCount=rows.filter((row,i)=>finite(prices[i])&&prices[i]>0&&qualified(row,dates[a+i])===true).length;
 if(base.observedCount!==b-a||base.qualifiedCount!==b-a)return unknown('formation-session-missing-invalid-or-unqualified');
 const previous=byDate.get(dates[prior]),priorPrice=previous?.close;
 if(!finite(priorPrice)||priorPrice<=0||qualified(previous,dates[prior])!==true)return unknown('immediately-preformation-close-unqualified');
 // No compression of the axis. Centered levels mirror the original dot products.
 const mx=(a+b-1)/2,my=prices.reduce((n,p)=>n+p,0)/prices.length;
 let xx=0,yy=0,xy=0;for(let i=0;i<prices.length;i++){const dx=a+i-mx,dy=prices[i]-my;xx+=dx*dx;yy+=dy*dy;xy+=dx*dy;}
 const r2=xx>0&&yy>0?xy*xy/(xx*yy):null,pret=prices.at(-1)/priorPrice-1;
 if(r2===null||![xx,yy,xy,r2,pret].every(finite))return unknown('constant-degenerate-or-nonfinite-price-level-regression');
 if(r2< -1e-12||r2>1+1e-12)return unknown('price-level-rSquared-outside-roundoff-bounds');
 return {...base,available:true,formationReturn:pret,rSquared:Math.min(1,Math.max(0,r2)),priorClose:priorPrice,lastFormationClose:prices.at(-1),reason:null};
}

export function c1WeeklyFormationReceipt({sourceDate,dates,histories,qualified}={}){
 const bounds=c1WeeklyFormationBounds(sourceDate,dates),facts={};
 for(const symbol of Object.keys(histories).sort())facts[symbol]=c1WeeklyFormationFacts({symbol,bounds,dates,bars:histories[symbol],qualified});
 const input=Object.keys(histories).sort().map(symbol=>[symbol,dates.slice(Math.max(0,bounds.priorIndex),bounds.endExclusive).map(date=>{
  const row=histories[symbol].find(p=>p.date===date);return [date,row?.close??null,Boolean(row)&&qualified(row,date)===true];
 })]);
 return {contract:'c1-original-r6-monthly-formation-v1',sourceDate,bounds,facts,inputSHA256:sha(input),calendarSHA256:sha(dates),priceLevelsNotLogarithms:true,allDataStrictlyBeforeSourceMonth:true};
}
