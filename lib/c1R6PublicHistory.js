// Only the server's verified public index reader registers exact references.
// No serialized proof flag, date, ticker, account record or unverified array
// can join this cache. A replaced index can be garbage collected immediately.
const publicBooks=new WeakSet(),publicSessions=new WeakSet();
export function registerC1PublicHistory(record){
 if(!record||!Object.isFrozen(record)||record.universe!=='sp500'||!Array.isArray(record.model?.sessions)||
    !Object.isFrozen(record.model.sessions))return record;
 publicBooks.add(record);
 for(const session of record.model.sessions)if(session&&Object.isFrozen(session)&&
    !session.accountHoldingSignals&&!session.legacyHoldingSignals)publicSessions.add(session);
 return record;
}
export const isC1PublicHistorySession=session=>publicSessions.has(session);
export const isC1PublicHistoryBook=book=>publicBooks.has(book);
