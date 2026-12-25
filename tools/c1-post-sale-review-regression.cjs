const assert=require('node:assert/strict');
const {reviewAfterR6Sale}=require('./research-module-loader.cjs').createResearchModuleLoader(process.cwd()).load('lib/c1PostSaleReview.js');
function scenario({size=4,filled=size,held=10}={}){
  const ticket={id:'saved',side:'sell',shares:filled,symbol:'AAA'};
  const order={id:'s',symbol:'AAA',side:'sell',shares:size,sleeve:'base'};
  const plan={openingBooks:{base:{positions:{AAA:{shares:held}}}},orders:[order,{...order,id:'protect',condition:'stop'}]};
  const session={date:'2026-12-21',revision:5,tickets:[ticket],plan,fills:[{...order,orderId:'s',shares:filled}]};
  const decision={current:true,revision:5,sourceSessionDate:'2026-12-18',weeklyPolicy:{contract:'c1-r6-feasible-weekly-retain-six-v1',status:'ACTIVE'},decisionId:'verified',brokerageCashCurrent:true};
  const view={decision,intradaySession:session};
  const execution={...JSON.parse(JSON.stringify(view)),openingPlan:{providerVerified:true,date:session.date},
    manualRecommendations:{status:'ready',policy:'c1-owner-authorized-manual-20260911',decisionId:'verified',revision:5,
    sourceSessionDate:'2026-12-18',date:session.date,observedAt:'2026-12-21T15:00:00.000Z',validUntil:'2026-12-21T15:10:00.000Z',orders:[{side:'buy'}]}};
  const notices=[],accepted=[],calls=[];
  const args={view,ticket,key:'test',clock:()=>new Date('2026-12-21T15:01:00Z'),isCurrent:()=>true,
    notice:state=>notices.push(state),accept:e=>accepted.push(e),read:async(key,owner,fetcher,options)=>{
      calls.push([key,options.deferTradeHistory]);
      return {response:{ok:true},execution};
    }};
  return {args,execution,run:async(expected,publish=false,count=1)=>{
    await reviewAfterR6Sale(args);
    assert.deepEqual(notices,expected);
    assert.deepEqual(accepted,publish?[execution]:[]);
    assert.deepEqual(calls,count?[['test',true]]:[]);
  }};
}
async function main(){
  for(const size of [4,10])await scenario({size}).run(['checking','complete'],true);
  await scenario({filled:2}).run(['waiting'],false,0);
  for(const [change,state] of [
    [a=>a.ticket.side='buy'],[a=>a.view.decision.weeklyPolicy=null],
    [a=>a.view.intradaySession.tickets=[],'unavailable'],
    [a=>a.view.intradaySession.tickets=[{...a.ticket,shares:1}],'unavailable'],
    [a=>a.view.decision.weeklyPolicy.status='OFF_CYCLE','off-cycle'],
    [a=>a.clock=()=>new Date('2026-12-21T22:00:00Z'),'closed'],
    [a=>a.view.intradaySession.recordingBlockedReason='blocked','unavailable'],
    [a=>a.isCurrent=()=>false]
  ]){
    const s=scenario();change(s.args);await s.run(state?[state]:[],false,0);
  }
  for(const change of [
    e=>e.decision.revision++,e=>e.decision.decisionId='other',e=>e.decision.brokerageCashCurrent=false,
    e=>e.intradaySession.tickets=[],e=>e.intradaySession.revision++,e=>e.intradaySession.date='2026-12-18',
    e=>e.openingPlan.providerVerified=false,e=>e.openingError='unverified',
    e=>e.manualRecommendations.status='blocked',e=>e.manualRecommendations.validUntil='2026-12-21T15:01:00Z',
    e=>e.manualRecommendations.orders.push({side:'sell'})
  ]){
    const s=scenario();change(s.execution);await s.run(['checking','unavailable']);
  }
  const noBuy=scenario();noBuy.execution.manualRecommendations.orders=[];await noBuy.run(['checking','complete'],true);
  const superseded=scenario(),read=superseded.args.read;let active=true;superseded.args.isCurrent=()=>active;
  superseded.args.read=async(...a)=>{active=false;return read(...a);};
  await superseded.run(['checking']);
  const failed=scenario();failed.args.read=async()=>{throw Error('timeout');};
  await failed.run(['checking','unavailable'],false,0);
  console.log('PASS: automatic R6 recheck after exits and trims, pending fills, stale and superseded reviews, receipt safety');
}
main().catch(e=>{console.error(e);process.exitCode=1;});
