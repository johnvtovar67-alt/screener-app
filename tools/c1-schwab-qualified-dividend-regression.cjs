// Synthetic broker exports only. The tests do not use an account service or network.
const assert=require('node:assert/strict'),fs=require('node:fs'),{createHash}=require('node:crypto');
const {createResearchModuleLoader}=require('./research-module-loader.cjs');
const {restoreDailyRefresh}=require('./c1-saved-weekly-sale-inverse.cjs');
const file='lib/c1BrokerStatementReview.js',source=fs.readFileSync(file,'utf8');
const pin=require('./fixtures/c1-schwab-qualified-dividend-inverse.json')[file];
const blob=s=>createHash('sha1').update('blob '+Buffer.byteLength(s)+'\0'+s).digest('hex');
assert.equal(blob(source),pin.afterHash);
let before=source;
for(const chunk of [...pin.chunks].reverse()){
 assert.equal(before.split(chunk.after).length,2);
 before=before.replace(chunk.after,()=>chunk.before);
}
assert.equal(blob(before),pin.beforeHash);
assert.equal(restoreDailyRefresh(file,source),restoreDailyRefresh(file,before));
assert.equal(restoreDailyRefresh(file,source+' '),source+' ');

const {parseC1BrokerStatement:parse,reviewC1BrokerStatement:review}=createResearchModuleLoader().load(file);
const header='"Date","Action","Symbol","Description","Quantity","Price","Fees & Comm","Amount"\r\n';
const credit='"05/07/2026","Qualified Dividend","ABC","Example, Inc.","","","","$4.75"';
const debit='"05/06/2026","Buy","XYZ","Example Core","2","$31.50","","-$63.00"';
const statementText=header+credit+'\r\n'+debit+'\r\n';
const account={contract:'c1-private-account-v1',revision:2,adoption:{sourceSessionDate:'2026-05-05',actualCash:500},
 records:[{date:'2026-05-06',complete:true,fills:[]}],
 brokerageCash:{balance:441.75,observedAt:'2026-05-07T16:00:00Z',source:'manual-broker-balance'}};
const input={account,portfolio:[{symbol:'XYZ',role:'Core',shares:2,avgCost:31.5}],statementText,now:new Date('2026-05-07T17:00:00Z')};
const saved=JSON.stringify(account),r=review(input),again=review(input);
assert.equal(r.status,'review-only');
assert.equal(r.reviewId,again.reviewId);
assert.equal(JSON.stringify(account),saved);
assert.equal(r.pnlCashEvents.length,1);
const event=r.pnlCashEvents[0];
assert.deepEqual([event.kind,event.symbol,event.netCash,event.date],['dividend','ABC',4.75,'2026-05-07']);
assert.equal(event.statementEvidence[0].reportedAction,'Qualified Dividend');
assert.equal(r.pnlCashNet,4.75);
assert.equal(r.externalCapitalNet,-63);
assert.equal(r.matchedTrades.length,0);
assert.equal(r.afterKnownEventsCash,441.75);
assert.equal(r.remainingRoundedBalanceAdjustment.amount,0);
const ordinary=review({...input,statementText:statementText.replace('Qualified Dividend','Cash Dividend')});
assert.notEqual(r.bindings.statementHash,ordinary.bindings.statementHash);
assert.equal(ordinary.afterKnownEventsCash,r.afterKnownEventsCash);
assert.equal(ordinary.pnlCashEvents[0].statementEvidence[0].evidenceId,event.statementEvidence[0].evidenceId);
for(const label of ['Cash Dividend','Qualified Dividend']){
 assert.throws(()=>parse(statementText+credit.replace('Qualified Dividend',label)),/duplicate statement activity/);
}
for(const label of ['Nonqualified Dividend','Reinvest Dividend','Qualified Dividend Reinvest','Qualified Dividend 2','Unknown']){
 assert.throws(()=>parse(statementText.replace('Qualified Dividend',label)),/action is unsupported/);
}
for(const row of [credit.replace('"ABC"','""'),credit.replace('$4.75','-$4.75'),credit.replace('$4.75','$0'),
 credit.replace('"","",""','"1","",""'),credit.replace('"","",""','"","2",""'),credit.replace('"","",""','"","","0.01"')]){
 assert.throws(()=>parse(header+row),/cash event is inconsistent/);
}
assert.equal(parse('Date\tAction\tSymbol\tQuantity\tPrice\tFees & Comm\tAmount\n5/7/2026\tQualified Dividend\tABC\t\t\t\t4.75').rows[0].action,'Cash Dividend');
console.log('PASS: qualified dividend cash credit, original evidence, Core separation, repeat preview, unchanged account, invalid and duplicate rows rejected.');
