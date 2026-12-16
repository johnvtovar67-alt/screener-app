// No live data, requests, funding permissions or writes.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),crypto=require('node:crypto');
const read=p=>fs.readFileSync(p,'utf8'),pins=require('./fixtures/c1-cash-display-inverse.json');
const {restoreDailyRefresh,restoreReconciledOrders}=require('./c1-saved-weekly-sale-inverse.cjs');
const blob=s=>crypto.createHash('sha1').update('blob '+Buffer.byteLength(s)+'\0'+s).digest('hex');
for(const [p,pin] of Object.entries(pins)){
 const source=restoreReconciledOrders(p,read(p));
 assert.equal(blob(source),pin.afterHash);
 let original=source;
 for(const {before,after} of [...pin.chunks].reverse()){
  assert.equal(original.split(after).length,2);
  original=original.replace(after,()=>before);
 }
 assert.equal(blob(original),pin.beforeHash);
 assert.equal(restoreDailyRefresh(p,source),restoreDailyRefresh(p,original));
 assert.equal(restoreDailyRefresh(p,source+' '),source+' ');
}
const home=read('pages/index.js'),form=read('components/C1BrokerCashReview.js');
const begin=home.indexOf('function c1CashReviewNotice('),end=home.indexOf('function c1ApprovedRepairReceipt(');
assert(begin>=0&&end>begin);
const notice=vm.runInNewContext('('+home.slice(begin,end).trim()+')');
const books=cash=>({base:{cash},cooldown15:{cash:350},sector40:{cash:150}});
const date='2026-12-11';
const decision={current:true,revision:7,sourceSessionDate:date,currentCashSource:'confirmed-brokerage-balance',brokerageCashCurrent:true,
 brokerageCash:1000,recordedLedgerCash:1061.25,financialOpeningBooks:books(200),cashAccountingStatus:{status:'applied'},cashAccounting:{sourceSessionDate:date}};
const openingPlan={cashAccountingStatus:'review-required',providerVerified:true,sourceSessionDate:date,brokerageCash:1000,
 openingBooks:books(561.25),projectedBooks:books(0)};
const view={decision,openingPlan,intradaySession:{fills:[{side:'sell'}],revision:7}},original=JSON.stringify(view);
assert.match(notice(view).message,/\$61\.25 more/);
assert.equal(notice(view).paused,true);
assert.equal(JSON.stringify(view),original);
const plan=fields=>notice({...view,openingPlan:{...openingPlan,...fields}});
assert.match(plan({openingBooks:books(372.96)}).message,/\$127\.04 less/);
assert.equal(plan({cashAccountingStatus:undefined}),null);
assert.equal(plan({sourceSessionDate:'2026-12-10'}),null);
assert.equal(plan({providerVerified:false}),null);
assert.doesNotMatch(plan({openingBooks:{base:{cash:1}}}).message,/\$/);
assert.doesNotMatch(plan({brokerageCash:123}).message,/\$/);
assert.equal(notice({decision:{...decision,current:false},openingPlan}),null);
assert.equal(notice({decision:{...decision,accountMismatch:true},openingPlan}),null);
const withoutPlan=notice({...view,openingPlan:null});
assert.equal(withoutPlan.paused,false);
assert.equal(withoutPlan.message,notice(view).message);
assert.equal(notice({...view,openingPlan:null,intradaySession:{fills:[{}],revision:6}}),null);
assert.match(notice({decision}).message,/\$300\.00 less/);
assert.equal(notice({decision:{...decision,financialOpeningBooks:books(505)}}),null);
assert.equal(notice({decision:{...decision,brokerageCashCurrent:false}}),null);
assert.equal(notice({decision:{...decision,financialOpeningBooks:books(500)}}),null);
assert(home.includes('cashNotice={cashNotice}'));
assert(home.includes('accountResponseVerified&&accountMatches&&!coreCashReviewPending?c1CashReviewNotice(accountView):null'));
assert(home.includes('Review cash activity')&&home.includes("getElementById('c1-statement-review')")&&form.includes('id="c1-statement-review"'));
// Exercise the component's actual pre-render guards and effects without JSX.
const pre=form.slice(form.indexOf('function C1BrokerCashReview('),form.indexOf(' return <section className="card c1TradeRecorder"'));
const win={location:{hash:'#review=old',pathname:'/',search:'?view=account'},history:{replaceState:(_,title,url)=>{
 assert.equal(url,'/?view=account');win.location.hash='';
}},addEventListener:(event,fn)=>{assert.equal(event,'hashchange');win.changed=fn;}};
const render=vm.runInNewContext('('+pre+'return "visible";})',{
 window:win,C1_BROKER_CASH_RECOVERY_PREFIX:'#review=',
 useState:v=>[v,()=>{}],useRef:v=>({current:v}),useEffect:fn=>fn(),
 loadC1BrokerCashRecovery(){throw Error('No earlier recovery may start');}
});
assert.equal(render({decision,applied:true}),null);
assert.equal(win.location.hash,'');
win.location.hash='#other';win.changed();assert.equal(win.location.hash,'#other');
win.location.hash='#review=again';win.changed();assert.equal(win.location.hash,'');
assert.equal(render({decision,applied:true,cashNotice:notice(view),ready:true}),'visible');
assert.equal(render({decision,applied:false,cashNotice:notice(view),ready:true}),'visible');
assert(form.includes('if(manualOnly||!recovery')&&form.includes('confirmed&&(!requiresAttribution||attributionConfirmed)'));
console.log('PASS: signed cash difference, post-sale evidence, stale and incomplete views, earlier repair and manual-only statement review.');
