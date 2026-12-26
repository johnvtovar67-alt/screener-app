import {freshAt} from './c1WeeklyRelativeFacts';
import {isUsMarketSessionDay,latestCompletedMarketSessionDay,marketSessionDistance,previousMarketSessionDay} from './marketSession';

export const R6_SWING_EXIT_OVERLAY=Object.freeze({
  contract:'r6-swing-two-exit-v1',
  effectiveSessionDate:'2026-12-28',
  firstCloseReason:'r6-first-close-exit',
  firstWeekReason:'r6-first-week-reversal',
});

const finite=value=>typeof value==='number'&&Number.isFinite(value);
const positive=value=>finite(value)&&value>0;
const validDay=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&
  Number.isFinite(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value&&isUsMarketSessionDay(value);
const unique=(rows,symbol)=>{const found=(rows||[]).filter(row=>row?.symbol===symbol);return found.length===1?found[0]:null;};

// Exit evidence uses only dated adjusted closes for the holding and SPY. It has
// no dependency on current index membership, selection signals or QQQ.
function acceptedAdjustedClose(frame,symbol){
  if(!frame||!validDay(frame.date)||!Number.isFinite(Date.parse(frame.decisionAt))||
     latestCompletedMarketSessionDay(frame.decisionAt)!==frame.date||!freshAt(frame,frame.date,frame.decisionAt))return null;
  const bar=unique(frame.prices,symbol);
  if(!bar||bar.adjusted!==true||bar.tradeObserved===false||bar.nativeQualified!=null||bar.nativeUnitsQualified!=null||
     !positive(bar.close)||!freshAt(bar,frame.date,frame.decisionAt)||bar.date&&bar.date!==frame.date)return null;
  return bar.close;
}

function firstCloseCheck({byDate,symbol,sourceSessionDate}){
  const dates=[];let cursor=sourceSessionDate;
  for(let i=0;i<20;i++){dates.unshift(cursor);cursor=previousMarketSessionDay(cursor);}
  const all=[cursor,...dates];
  const closes=Object.fromEntries(['stock','SPY'].map(kind=>[kind,all.map(date=>{
    const frame=byDate.get(date);return acceptedAdjustedClose(frame,kind==='stock'?symbol:'SPY');
  })]));
  const missing=Object.values(closes).some(values=>values.length!==21||values.some(value=>!positive(value)));
  if(missing)return {status:'unverified',reason:'twenty-session-adjusted-close-or-SPY-evidence-unavailable',benchmark:'SPY'};
  const stock=closes.stock,spy=closes.SPY,current=stock.at(-1),sma20=stock.slice(-20).reduce((sum,value)=>sum+value,0)/20;
  const stockReturn20=(current/stock[0]-1)*100,spyReturn20=(spy.at(-1)/spy[0]-1)*100;
  return {status:'verified',triggered:current<sma20&&stockReturn20<spyReturn20,close:current,sma20,stockReturn20,spyReturn20,
    benchmark:'SPY',sameTwentySessions:true,strictComparisons:true,adjusted:true,windowStart:all[0],windowEnd:sourceSessionDate};
}

function firstWeekCheck({byDate,symbol,openedAt,sourceSessionDate,effectiveSessionDate}){
  if(sourceSessionDate<effectiveSessionDate)return {status:'not-active'};
  if(!validDay(openedAt)||openedAt>sourceSessionDate)return {status:'unverified',reason:'verified-entry-date-unavailable'};
  const positionSession=marketSessionDistance(openedAt,sourceSessionDate)+1;
  if(positionSession<1)return {status:'unverified',reason:'invalid-entry-session-distance'};
  if(positionSession>5)return {status:'expired',positionSession};
  const dates=[];let cursor=sourceSessionDate;
  for(let i=0;i<9;i++){cursor=previousMarketSessionDay(cursor);dates.unshift(cursor);}
  const tenDates=[...dates,sourceSessionDate];
  if(tenDates.length!==10||tenDates.some((date,index)=>index>0&&marketSessionDistance(tenDates[index-1],date)!==1))
    return {status:'unverified',reason:'ten-consecutive-adjusted-closes-unavailable',positionSession};
  const tenCloses=tenDates.map(date=>acceptedAdjustedClose(byDate.get(date),symbol));
  if(tenCloses.some(value=>!positive(value)))return {status:'unverified',reason:'adjusted-close-unavailable',positionSession};
  const holdingDates=[];cursor=openedAt;
  for(let i=0;i<positionSession;i++){holdingDates.push(cursor);cursor=nextSession(cursor);}
  if(holdingDates.at(-1)!==sourceSessionDate||holdingDates.some((date,index)=>index>0&&marketSessionDistance(holdingDates[index-1],date)!==1))
    return {status:'unverified',reason:'continuous-first-week-history-unavailable',positionSession};
  const holdingCloses=holdingDates.map(date=>acceptedAdjustedClose(byDate.get(date),symbol));
  if(holdingCloses.some(value=>!positive(value)))return {status:'unverified',reason:'entry-window-adjusted-close-unavailable',positionSession};
  const close=tenCloses.at(-1),sma10=tenCloses.slice(-10).reduce((sum,value)=>sum+value,0)/10,highSinceEntry=Math.max(...holdingCloses);
  const belowHighPct=(1-close/highSinceEntry)*100,triggered=close<=highSinceEntry*.95&&close<sma10;
  return {status:'verified',triggered,positionSession,close,sma10,highSinceEntry,belowHighPct,thresholdPct:5,entryCloseIncluded:true,adjusted:true};
}

function nextSession(date){let cursor=date;for(let i=0;i<10;i++){cursor=new Date(Date.parse(cursor+'T00:00:00Z')+86400000).toISOString().slice(0,10);if(isUsMarketSessionDay(cursor))return cursor;}return null;}

export function evaluateR6SwingExitOverlay({reviews=null,sessions=[],accountPolicy,sourceSessionDate,effectiveSessionDate=R6_SWING_EXIT_OVERLAY.effectiveSessionDate}={}){
  if(!reviews||typeof reviews!=='object'||Array.isArray(reviews)||!validDay(sourceSessionDate)||!validDay(effectiveSessionDate)||sourceSessionDate<effectiveSessionDate)return reviews;
  const ordered=[...sessions].filter(row=>row?.date<=sourceSessionDate).sort((a,b)=>String(a.date).localeCompare(String(b.date)));
  if(ordered.some((row,index)=>!validDay(row?.date)||index>0&&row.date===ordered[index-1].date))throw new Error('Unique chronological accepted R6 exit sessions required');
  const byDate=new Map(ordered.map(row=>[row.date,row]));
  if(!byDate.has(sourceSessionDate))return reviews;
  const output={...reviews};
  for(const [symbol,review] of Object.entries(reviews)){
    const positionSession=validDay(review.openedAt)?marketSessionDistance(review.openedAt,sourceSessionDate)+1:null;
    const firstClose=firstCloseCheck({byDate,symbol,sourceSessionDate});
    const reversal=firstWeekCheck({byDate,symbol,openedAt:review.openedAt,sourceSessionDate,effectiveSessionDate});
    const triggerReasons=[];
    if(firstClose.status==='verified'&&firstClose.triggered)triggerReasons.push(R6_SWING_EXIT_OVERLAY.firstCloseReason);
    if(reversal.status==='verified'&&reversal.triggered)triggerReasons.push(R6_SWING_EXIT_OVERLAY.firstWeekReason);
    let trigger=review.trigger,exitReason=review.exitReason;
    const saved=(accountPolicy?.stockMomentumExitEvidence||[]).filter(row=>row.symbol===symbol&&row.episodeId===review.episodeId&&
      [R6_SWING_EXIT_OVERLAY.firstCloseReason,R6_SWING_EXIT_OVERLAY.firstWeekReason].includes(row.reason)&&
      validDay(row.triggerSourceSessionDate)&&row.triggerSourceSessionDate>=effectiveSessionDate&&row.triggerSourceSessionDate<=sourceSessionDate)
      .sort((a,b)=>a.triggerSourceSessionDate.localeCompare(b.triggerSourceSessionDate))[0];
    if(saved&&(!trigger||saved.triggerSourceSessionDate<trigger.sourceSessionDate)){
      trigger={sourceSessionDate:saved.triggerSourceSessionDate,reason:saved.reason,signalReasons:[saved.reason],savedEvidence:true};
      exitReason=saved.reason;
    }
    if(triggerReasons.length){
      const selected=triggerReasons.includes(R6_SWING_EXIT_OVERLAY.firstWeekReason)?R6_SWING_EXIT_OVERLAY.firstWeekReason:R6_SWING_EXIT_OVERLAY.firstCloseReason;
      const figures={...(triggerReasons.includes(R6_SWING_EXIT_OVERLAY.firstCloseReason)?{firstClose}:{}),
        ...(triggerReasons.includes(R6_SWING_EXIT_OVERLAY.firstWeekReason)?{firstWeekReversal:reversal}:{})};
      if((review.confirmed===true||Boolean(saved))&&trigger){
        trigger={...trigger,additionalSignals:[...new Set([...(trigger?.additionalSignals||[]),...triggerReasons])],figures};
      }else{
        trigger={sourceSessionDate,reason:selected,signalReasons:triggerReasons,figures,remainingShares:review.shares??null,
          nextRegularOpenDate:nextSession(sourceSessionDate)};
        exitReason=selected;
      }
    }
    output[symbol]={...review,confirmed:review.confirmed===true||Boolean(saved)||triggerReasons.length>0,trigger,exitReason,
      swingExitEvidence:{contract:R6_SWING_EXIT_OVERLAY.contract,sourceSessionDate,positionSession,firstClose,firstWeekReversal:reversal,
        triggerReasons,remainingShares:review.shares??null,nextRegularOpenDate:trigger?.nextRegularOpenDate||null,
        action:'full-remaining-swing-exit-at-next-regular-open'}};
  }
  return output;
}

export function summarizeR6SwingExit(review){
  const e=review?.swingExitEvidence;if(!e)return null;
  const parts=[];
  if(e.triggerReasons?.includes(R6_SWING_EXIT_OVERLAY.firstCloseReason))parts.push(`20-session close ${e.firstClose.close.toFixed(2)} vs SMA20 ${e.firstClose.sma20.toFixed(2)}; stock return ${e.firstClose.stockReturn20.toFixed(2)}% vs SPY ${e.firstClose.spyReturn20.toFixed(2)}%`);
  if(e.triggerReasons?.includes(R6_SWING_EXIT_OVERLAY.firstWeekReason))parts.push(`session ${e.firstWeekReversal.positionSession}, close ${e.firstWeekReversal.close.toFixed(2)}, high since entry ${e.firstWeekReversal.highSinceEntry.toFixed(2)}, ${e.firstWeekReversal.belowHighPct.toFixed(2)}% below high, SMA10 ${e.firstWeekReversal.sma10.toFixed(2)}`);
  if(!parts.length){const reasons=[e.firstClose?.status==='unverified'?'first-close evidence unavailable':null,
    e.firstWeekReversal?.status==='unverified'?`first-week evidence unavailable (${e.firstWeekReversal.reason})`:null].filter(Boolean);parts.push(...reasons);}
  return parts.length?`Signal close ${e.sourceSessionDate}. ${parts.join('. ')}. Sell ${e.remainingShares??'verified remaining'} Swing shares at the next regular open${e.nextRegularOpenDate?` ${e.nextRegularOpenDate}`:''}.`:null;
}
