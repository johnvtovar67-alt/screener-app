// Versioned server policy. No deployment variables, account fields or client
// input may move the cutover or reinterpret a previously issued review.
import {isUsMarketSessionDay} from './marketSession';

export function validatedR6TrendFirstClose(date){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(Date.parse(date))||
    new Date(date).toISOString().slice(0,10)!==date||date<'2026-12-16'||!isUsMarketSessionDay(date))
  throw new Error('A prospective R6 exchange close is required');
 return date;
}
export function r6TrendFirstClose(){
 return validatedR6TrendFirstClose('2026-12-16');
}
