// Offline component test with the real account/screen join and a fixed market clock.
// No storage, broker calls, network or production records.
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const React=require('react'),{renderToStaticMarkup}=require('react-dom/server');
const babel=require('next/dist/compiled/babel/core'),{createResearchModuleLoader}=require('./research-module-loader.cjs');
const F='2026-12-18',D='2026-12-21',opened=D+'T15:00:00.000Z',validUntil=D+'T15:01:00.000Z';
const realDate=Date;
let at=realDate.parse(opened);
global.Date=class extends realDate{
 constructor(...args){super(...(args.length?args:[at]));}
 static now(){return at;}
};
try{
 const loader=createResearchModuleLoader();
 const {C1_R6_ENGINE:engine}=loader.load('lib/c1WeeklyPolicy.js');
 const {C1_MANUAL_POLICY:policy}=loader.load('lib/c1ManualRecommendations.js');
 function compile(file,view){
  const code=babel.transformSync(fs.readFileSync(file,'utf8'),{
   filename:file,babelrc:false,configFile:false,presets:[[require.resolve('next/babel'),{'preset-env':{modules:'commonjs'}}]]
  }).code;
  const record={exports:{}};
  new Function('require','module','exports',code)(n=>n.startsWith('../lib/')?loader.load(n,path.resolve(file)):
   n==='./C1AccountOpportunitiesView'?view:n==='./R6TemporaryQqqCard'?function R6TemporaryQqqCardTestStub(){return null}:n==='./R6MissedBuySecondChanceCard'?function R6MissedBuySecondChanceCardTestStub(){return null}:require(n.startsWith('@babel/runtime/')?'next/dist/compiled/'+n:n),record,record.exports);
  return record.exports;
 }
 const view=compile('components/C1AccountOpportunitiesView.js');
 const Opportunities=compile('components/C1AccountOpportunities.js',view).default;
 function fixture(){
  const symbols=['AAA','BBB','CCC','DDD'],targets=['DDD','BBB','CCC'],sourceSessionDate=F;
  const stockScreen={sourceSessionDate,weeklyEngine:engine,scan:{sourceSessionDate,complete:true},candidates:symbols.map(symbol=>({symbol}))};
  const actionVersion='test-action-1',decisionId='test-1',revision=1,policyVersion='c1-account-policy-v2';
  const FSealSHA256='test-F',DSealSHA256='test-D';
  const q5={ordinarySymbols:symbols.slice(0,3),reserve:{symbol:'DDD',replaced:'AAA',rank:4},positions:[]};
  const weeklyPolicy={contract:engine,status:'ACTIVE',sourceDate:F,FSealSHA256,DSealSHA256,
   targets,lastCompletedMembership:{sourceDate:F,targets:[...targets],FSealSHA256},q5};
  const blockedSymbols=['AAA','BBB'];
  const accountPolicy={active:true,complete:true,version:policyVersion,blockedSymbols,
   stockCooldowns:blockedSymbols.map(symbol=>({symbol,active:true,loss:true,resumesOn:'2027-01-08'}))};
  const ratings=symbols.map(symbol=>({symbol,rating:symbol==='DDD'?'Buy':'Watch',entryEvidence:{sector:'Energy',momentumScore:98,close:95},
   screenReview:{why:symbol==='CCC'?'A verified company event blocks new purchases.':'Waiting for review.'}}));
  const weeklyScreenEvidence={contract:'c1-r6-server-screen-evidence-v1',engine,sourceSessionDate,decisionId:actionVersion,
   FSealSHA256,DSealSHA256,validUntil,ratings};
  const decision={contract:'c1-account-decision-v1',current:true,revision,sourceSessionDate,actionVersion,decisionId,
   weeklyPolicy,weeklyScreenEvidence,stockScreen,accountPolicy,accountActions:[],positions:[],brokerageCash:2000,brokerageCashCurrent:true};
  const orders=[{symbol:'DDD',shares:7,side:'buy',estimatedPrice:96,id:'DDD-1',sleeve:'base',
   accountPolicyVersion:policyVersion,accountActionVersion:actionVersion}];
  const checked={date:D,observedAt:opened,sourceSessionDate,orders};
  return {decision,openingPlan:{...checked,providerVerified:true},screenCurrent:true,
   manualRecommendations:{...checked,policy,policyVersion,revision,actionVersion,decisionId,status:'ready',validUntil},
   screenRows:symbols.map(symbol=>({symbol,price:96,expertDecision:{metrics:{quoteFreshnessPass:true}}}))};
 }
 function draw(input,tab='opportunities'){
  const before=JSON.stringify(input);
  const html=renderToStaticMarkup(React.createElement(Opportunities,{...input,view:tab}));
  assert.equal(JSON.stringify(input),before);
  assert.doesNotMatch(html,/\b(GT10|Q5)\b/);
  return html;
 }
 function blocked(input){
  for(const tab of ['opportunities','portfolio'])assert.doesNotMatch(draw(input,tab),/idea green|pill green|Buy 7 shares|checked quantity below/);
 }
 const active=fixture(),html=draw(active);
 assert.match(html,/DDD.*Reserve.*AAA on loss cooldown.*checked quantity below/);
 assert.match(html,/BBB.*Ordinary selection.*Loss cooldown until 2027-01-08/);
 assert.match(html,/CCC.*Ordinary selection.*company event blocks new purchases/);
 assert.match(html,/Unused allocations remain in strategic cash/);
 assert.match(html,/idea green.*Reserve for AAA.*Buy 7 shares/);
 assert.match(draw(active,'portfolio'),/BUY.*DDD.*Reserve.*Buy 7 shares/);
 assert.doesNotMatch(html,/Blocked picks have no substitutes|Reserve position/);
 const waiting=fixture();
 waiting.decision.weeklyPolicy.status='PENDING_OPENING';
 waiting.decision.weeklyPolicy.DSealSHA256=waiting.decision.weeklyScreenEvidence.DSealSHA256=null;
 waiting.openingPlan=null;
 waiting.manualRecommendations={status:'waiting',orders:[]};
 blocked(waiting);
 assert.match(draw(waiting),/DDD.*Reserve.*Opening and account checks pending/);
 for(const change of [
  x=>x.decision.accountMismatch=true,x=>x.decision.current=false,x=>x.screenCurrent=false,
  x=>x.decision.weeklyPolicy.status='OFF_CYCLE',x=>x.decision.weeklyPolicy.status='PENDING_OPENING',
  x=>x.openingError='Stale quote',x=>x.openingPlan=null,x=>x.manualRecommendations.orders=[],
  x=>x.manualRecommendations.orders[0].recordingOnly=true,x=>x.manualRecommendations.orders[0].condition='pending',
  x=>x.manualRecommendations.orders[0].shares=0,x=>x.decision.weeklyPolicy.lastCompletedMembership.targets[0]='AAA',
  x=>x.decision.weeklyScreenEvidence.decisionId='earlier',x=>x.decision.weeklyScreenEvidence.FSealSHA256='other',
  x=>x.decision.accountPolicy.blockedSymbols.push('DDD'),x=>x.decision.activeExitSymbols=['DDD'],
  x=>x.executionDecision={...x.decision,revision:2},x=>x.screenRows.at(-1).dataFeedSnapshotStale=true,
  x=>x.decision.weeklyScreenEvidence.ratings.at(-1).rating='Watch'
 ]){const x=fixture();change(x);blocked(x);}
 at=Date.parse(validUntil);blocked(active);at=Date.parse(opened);
 const plain=fixture();delete plain.decision.weeklyPolicy.q5;
 assert.match(draw(plain),/Blocked picks have no substitutes.*idea green.*Buy 7 shares/);
 assert.doesNotMatch(draw(plain),/Reserve for AAA|Ordinary selection/);
 for(const [status,pattern] of [['pending',/Reserve position.*2026-12-24 close/],['passed',/Requalified as an ordinary R6 holding/],
  ['failed',/Reserve did not requalify.*verified exit instructions/],['unverified',/Reserve requalification is unverified/]]){
  const x=fixture(),d=x.decision;
  d.weeklyPolicy.status='OFF_CYCLE';d.weeklyPolicy.q5.reserve=null;
  d.weeklyPolicy.q5.positions=[{symbol:'DDD',status,reviewDate:'2026-12-24'}];
  d.positions=[{symbol:'DDD',role:'Swing',shares:3,stops:[{price:86.40}]}];
  x.openingPlan=null;x.manualRecommendations={status:'waiting',orders:[]};
  blocked(x);
  for(const tab of ['portfolio','opportunities']){
   const text=draw(x,tab);
   assert.match(text,pattern);
   assert.doesNotMatch(text,/Buy 7 shares|sell 3 shares|Recorded holding/);
   assert.doesNotMatch(draw({...x,decision:{...d,current:false}},tab),pattern);
   assert.doesNotMatch(draw({...x,decision:{...d,positions:[]}},tab),pattern);
   assert.doesNotMatch(draw({...x,decision:{...d,accountMismatch:true}},tab),pattern);
  }
  if(status==='failed'){
   assert.doesNotMatch(draw(x,'portfolio'),/SELL|Exit remaining/);
   d.weeklyPolicy.status='SOURCE_OR_LEDGER_CHANGED';
   assert.doesNotMatch(draw(x,'portfolio'),/Reserve did not requalify|SELL|Exit remaining/);
   d.weeklyPolicy.status='ACTIVE';
   d.positions[0].exits=[{reason:'r6-reserve-requalification',shares:3}];
   assert.match(draw(x,'portfolio'),/SELL — RESERVE REVIEW/);
   d.positions[0].exits.push({reason:'initial-stop',shares:3});
   assert.match(draw(x,'portfolio'),/Protective exits take priority.*STOP TRIGGERED/);
  }
 }
 console.log('PASS: R6 reserve nomination, ordinary and cash labels, checked green tiles, account and quote expiry, portfolio requalification, priority and stale isolation.');
}finally{global.Date=realDate;}
