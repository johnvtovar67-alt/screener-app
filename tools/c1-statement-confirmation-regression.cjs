// Fictional account, no provider calls, passwords, writes or performance history.
const assert=require('node:assert/strict'),fs=require('node:fs'),{createHash}=require('node:crypto');
const {createWorkflowFixture}=require('./fixtures/c1-trading-workflow.cjs');
const {restoreDailyRefresh,restoreReconciledOrders}=require('./c1-saved-weekly-sale-inverse.cjs');
const pins=require('./fixtures/c1-statement-confirmation-inverse.json');
const blob=text=>createHash('sha1').update('blob '+Buffer.byteLength(text)+'\0'+text).digest('hex');
for(const [file,pin] of Object.entries(pins)){
 const source=restoreReconciledOrders(file,fs.readFileSync(file,'utf8'));
 assert.equal(blob(source),pin.afterHash);
 let original=source;
 for(const {before,after} of [...pin.chunks].reverse()){
  assert.equal(original.split(after).length,2);
  original=original.replace(after,()=>before);
 }
 assert.equal(blob(original),pin.beforeHash);
 assert.equal(restoreDailyRefresh(file,source),restoreDailyRefresh(file,original));
 assert.equal(restoreDailyRefresh(file,source+' '),source+' ');
}
const start='2026-12-03',date='2026-12-04',now=new Date(date+'T22:30:00Z');
const f=createWorkflowFixture('buy',{baselineDate:start,portfolio:[{symbol:'CASH',role:'Swing',shares:5000,avgCost:1}]});
const {loader,portfolio}=f,engine=loader.load('lib/c1WeeklyEngine.js'),broker=loader.load('lib/c1BrokerCashReviewService.js');
const sessions=f.sessions.filter(row=>row.date<=date),book={...f.book,model:{sessions},
 captures:sessions.map(row=>({sessionDate:row.date,hash:'synthetic-workflow:'+row.date,observedAt:row.decisionAt}))};
const account=engine.selectC1WeeklyAccountPolicy({account:f.account,book:f.book,now:new Date(start+'T22:00:00Z')});
account.brokerageCash={balance:5003,source:'manual-broker-balance',observedAt:date+'T22:00:00Z'};
const initial=JSON.stringify(account);
const args={account,book,expectedRevision:account.revision,now,portfolioRecord:{portfolio,etag:'test-only'},
 statementText:'Date,Action,Symbol,Quantity,Price,Fees & Comm,Amount\n12/04/2026,Qualified Dividend,LLL,,,,3.00'};
function request(action){
 const context=engine.createC1WeeklyContext({account,book,now,clock:()=>now}),calls=[],capture=context.captureCompleted;
 assert(context.isScheduled(date));
 context.captureCompleted=(continued,input)=>{
  calls.push([continued.sourceSessionDate,Boolean(context.captureSuppressed)]);
  return capture(continued,input);
 };
 return engine.runC1WeeklyContext(context,()=>action(context,calls));
}
const review=request((context,calls)=>{
 const result=broker.reviewC1BrokerCashCorrection(args);
 assert.deepEqual(calls,[[date,true]]);
 assert.equal(context.finish(account).weeklyState.FSeals.length,0);
 assert.equal(result.financialPreview.accountingCash,5003);
 return result;
});
let delivered=0;
const confirmed={...args,confirmed:true,reviewId:review.reviewId,onConfirmedAnalysis:()=>{delivered++;}};
request((context,calls)=>{
 assert.throws(()=>broker.confirmC1BrokerCashCorrection({...confirmed,confirmed:false}),/Confirm/);
 assert.throws(()=>broker.confirmC1BrokerCashCorrection({...confirmed,portfolioRecord:{portfolio,etag:'changed'}}),/changed/);
 assert.equal(delivered,0);
 assert.deepEqual(calls,[[date,true]]);
});
const expected=request(()=>{
 const saved=broker.confirmC1BrokerCashCorrection({...confirmed,onConfirmedAnalysis:undefined});
 const analysis=f.service.deriveC1AccountAnalysis({account:saved,book,now});
 return JSON.stringify({saved,analysis});
});
request((context,calls)=>{
 let analysis,recorder;
 const saved=broker.confirmC1BrokerCashCorrection({...confirmed,onConfirmedAnalysis:(view,replay)=>{delivered++;analysis=view;recorder=replay;}});
 assert.equal(JSON.stringify({saved,analysis}),expected);
 assert.deepEqual(calls,[[date,true],[date,false]]);
 assert.equal(delivered,1);
 assert.equal(recorder.continued.sourceSessionDate,date);
 assert.equal(recorder.continued.actualCash,5003);
 assert.equal(recorder.account,analysis.account);
 assert.equal(saved.revision,account.revision+1);
 assert.equal(saved.cashAccountingCorrections.length,1);
 assert.equal(context.finish(saved).weeklyState.FSeals.length,0,'Missing source evidence cannot issue a weekly review');
 assert.equal(broker.confirmC1BrokerCashCorrection({...confirmed,account:saved}),saved);
 assert.equal(delivered,1);
 assert.equal(calls.length,2);
});
assert.equal(JSON.stringify(account),initial);
console.log('PASS: one suppressed statement pass, one final bound analysis, identical account and decision, evidence and idempotence preserved.');
