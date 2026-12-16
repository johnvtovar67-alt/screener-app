// Real account handler, local memory only. Two legitimate ticket references
// can share a prefix. A changed ID does not make a repeated sale a new one.
const assert=require('node:assert/strict');
const {fixture}=require('./c1-saved-weekly-sale-regression.cjs');
const clone=x=>JSON.parse(JSON.stringify(x));
async function main(){
 const {api,ticket}=await fixture(),f=api.fixture;
 const {intradayActivity:activity,revision}=f.account,first=activity.tickets[0];
 const original=JSON.stringify(f.rawStored),writes=f.writes;
 const record=(ticket,options={})=>api.request('POST',{operation:'record-intraday',expectedRevision:revision,ticket,...options});
 for(const saleSelection of [undefined,first.saleSelection]){
  const duplicate=await record({...first,id:'another-id',saleSelection});
  assert.equal(duplicate.status,422);assert.match(duplicate.body.error,/matching trade/);
  assert.equal(f.writes,writes);assert.equal(JSON.stringify(f.rawStored),original);
 }
 const next={...ticket(activity.plan,'T35',17,first.id+':part2'),price:196.41,fee:.22};
 const saved=await record(next,{preferSaleReceipt:true});
 assert.equal(saved.status,200,saved.body.error);
 const related=()=>clone(f.account.intradayActivity.fills.filter(row=>row.symbol==='T35'));
 const before=related();assert(before.length);
 const corrected=await api.request('POST',{operation:'correct-intraday-details',ticketId:first.id,
  expectedRevision:revision+1,price:120.84,fee:.04,executedAt:first.executedAt});
 assert.equal(corrected.status,200,corrected.body.error);
 assert.equal(f.writes,writes+2);
 assert.deepEqual(related(),before);
 assert.deepEqual(clone(f.account.intradayActivity.tickets[1]),next);
 const changed=f.account.intradayActivity.fills.filter(row=>row.symbol===first.symbol);
 assert(changed.length&&changed.every(row=>row.price===120.84));
 assert(Math.abs(changed.reduce((n,row)=>n+row.fee,0)-.04)<1e-9);
 const read=await api.request('GET');
 assert.equal(read.status,200);
 assert(Math.abs(read.body.decision.actualCash-(15000+first.shares*120.84-.04+17*196.41-.22))<1e-7);
 console.log('PASS: duplicate protection without receipt flags, exact ticket allocations and cash after correction and reload.');
}
main().catch(error=>{console.error(error);process.exitCode=1;});
