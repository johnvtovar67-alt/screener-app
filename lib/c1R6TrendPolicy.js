// Server-only release configuration. Never accept dates or enablement from
// an account, a saved plan, the client, or a query string. No default date.
import {isUsMarketSessionDay} from './marketSession';

export function r6TrendFirstClose(){
 const date=process.env.R6_ISOLATED_FIRST_CLOSE;
 if(!date)return null;
 if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(Date.parse(date))||
    new Date(date).toISOString().slice(0,10)!==date||date<'2026-12-18'||!isUsMarketSessionDay(date))
  throw new Error('A prospective R6 exchange close with a full warm-up session is required');
 return date;
}
