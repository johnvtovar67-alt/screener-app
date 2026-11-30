const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const root=process.cwd(),out=path.join(fs.mkdtempSync(path.join(require('os').tmpdir(),'c1-entry-memo-')),'qualification.json');
const {createResearchModuleLoader}=require(root+'/tools/research-module-loader.cjs'),loader=createResearchModuleLoader(root);
const M=loader.load('lib/c1EntryQualificationMemo.js'),native=loader.load('lib/c1R6NativeSimulator.js'),literal=(s,c)=>native.c1AccountRankEligible(s,c);
function inputs(){return {signal:{symbol:'AAA',sector:'Technology',price:100,researchNativePrice:100,avgVolume:1e7,riskPlan:{invalidationPrice:90},
 entryTiming:{available:true,liquidityPass:true,averageDollarVolume20:1e9,benchmarkRegime:'normal'},researchFactors:{factorCoverage:1,volatility60Pct:20}},
 config:{researchSignalSource:'price-only',minimumResearchFactorCoverage:0,requireLiquidityPass:true,minimumAverageDollarVolume:3e8,minimumPrice:5,maxVolatility60Pct:100,slippageBps:12}};}
const sections=[['config',M.C1_ENTRY_HARD_CONFIG_FIELDS],['signal',M.C1_ENTRY_HARD_SIGNAL_FIELDS],['entryTiming',M.C1_ENTRY_HARD_TIMING_FIELDS],['researchFactors',M.C1_ENTRY_HARD_FACTOR_FIELDS]];
const values=[undefined,null,NaN,Infinity,-Infinity,-0,0,1,-1,5,101,1e9,false,true,'0','5%','normal'];let comparisons=0,checks=0;
function compare(m,s,c){const expected=literal(s,c),actual=m.evaluate(s,c,literal);assert.equal(actual,expected);comparisons++;return actual;}
for(const [section,fields]of sections)for(const field of fields){
 const memo=M.createC1EntryQualificationMemo();
 for(const value of values){const {signal,config}=inputs(),target=section==='config'?config:section==='signal'?signal:signal[section];target[field]=value;
  const before=literal(signal,config);memo.register(config,[{signals:[signal],positionSignals:[signal]}]);assert.equal(compare(memo,signal,config),before);compare(memo,signal,config);
  assert.equal(Reflect.set(target,field,'changed'),false,'Registered dependency must remain immutable: '+section+'.'+field);compare(memo,signal,config);
 }
 checks++;
}
{
 const {signal,config}=inputs(),memo=M.createC1EntryQualificationMemo();assert.equal(compare(memo,signal,config),true);signal.entryTiming.averageDollarVolume20=1;assert.equal(compare(memo,signal,config),false,'Unregistered same-reference source remains literal/mutable');assert.equal(memo.counts.hits,0);checks++;
}
{
 const {signal,config}=inputs(),memo=M.createC1EntryQualificationMemo();memo.register(config,[{signals:[signal]}]);assert(compare(memo,signal,config));compare(memo,signal,config);assert.equal(memo.counts.hits,1);
 assert.equal(Reflect.set(signal.entryTiming,'averageDollarVolume20',1),false);assert.equal(Reflect.set(signal,'sector','Other'),false);assert.equal(Reflect.set(signal,'entryTiming',{}),false);
 assert.equal(Reflect.set(config,'minimumPrice',101),false);assert.equal(Reflect.set(config,'slippageBps',2.25),true,'Slippage remains genuine mutable execution state');compare(memo,signal,config);
 assert.equal(Object.isFrozen(signal.riskPlan),false,'Nonpredicate riskPlan internals must remain untouched');signal.riskPlan.invalidationPrice=91;compare(memo,signal,config);
 const revised=structuredClone(signal);revised.entryTiming.averageDollarVolume20=1;memo.register(config,[{signals:[revised]}]);assert.equal(compare(memo,revised,config),false,'Changed source/native/revision clone cannot borrow a pass');
 const nullable=structuredClone(signal);nullable.researchNativePrice=null;memo.register(config,[{signals:[nullable]}]);assert.equal(compare(memo,nullable,config),false);
 const absent=structuredClone(signal);delete absent.researchNativePrice;memo.register(config,[{signals:[absent]}]);assert.equal(compare(memo,absent,config),true,'Own-null/absence kept distinct');checks+=6;
}
{
 const memo=M.createC1EntryQualificationMemo();
 for(const regimes of [[],new Array(1),[undefined],[null],[NaN],[Infinity],[-0],[0],['normal'],['normal','defensive'],['defensive','normal']]){
  const {signal,config}=inputs();config.allowedBenchmarkRegimes=regimes;const before=literal(signal,config);memo.register(config,[{signals:[signal]}]);assert.equal(compare(memo,signal,config),before);compare(memo,signal,config);assert(Object.isFrozen(regimes));
 }
 checks++;
}
{
 const {signal,config}=inputs(),memo=M.createC1EntryQualificationMemo();let timing=signal.entryTiming;Object.defineProperty(signal,'entryTiming',{get:()=>timing,enumerable:true,configurable:true});memo.register(config,[{signals:[signal]}]);assert(compare(memo,signal,config));timing={...timing,liquidityPass:false};assert.equal(compare(memo,signal,config),false);assert.equal(memo.counts.hits,0,'Parent accessor must remain uncached');checks++;
}
{
 const {signal,config}=inputs(),memo=M.createC1EntryQualificationMemo();let regime='normal';config.allowedBenchmarkRegimes=['normal'];Object.defineProperty(config.allowedBenchmarkRegimes,0,{get:()=>regime,enumerable:true,configurable:true});memo.register(config,[{signals:[signal]}]);assert(compare(memo,signal,config));regime='defensive';assert.equal(compare(memo,signal,config),false);assert.equal(memo.counts.hits,0,'Regime index accessor must remain uncached');checks++;
}
{
 const {signal,config}=inputs(),memo=M.createC1EntryQualificationMemo();signal.entryTiming.averageDollarVolume20={toString:()=>String(1e9)};memo.register(config,[{signals:[signal]}]);assert(compare(memo,signal,config));signal.entryTiming.averageDollarVolume20.toString=()=>String(1);assert.equal(compare(memo,signal,config),false);assert.equal(memo.counts.hits,0,'Nonprimitive dependency remains uncached');checks++;
}
{
 const dispatch=loader.load('lib/c1WeeklyDispatch.js');let current=null;dispatch.installC1WeeklyContextReader(()=>current);
 const a=dispatch.registerC1WeeklyContext({}),b=dispatch.registerC1WeeklyContext({}),{signal,config}=inputs();a.entryQualificationMemo=M.createC1EntryQualificationMemo();b.entryQualificationMemo=M.createC1EntryQualificationMemo();
 a.entryQualificationMemo.register(config,[{signals:[signal]}]);b.entryQualificationMemo.register(config,[{signals:[signal]}]);
 current=a;assert.equal(native.c1AccountRankEligible(signal,config),true);assert.equal(native.c1AccountRankEligible(signal,config),true);assert.equal(a.entryQualificationMemo.counts.hits,1);
 current=b;assert.equal(native.c1AccountRankEligible(signal,config),true);assert.equal(b.entryQualificationMemo.counts.hits,0);assert.notEqual(a.entryQualificationMemo,b.entryQualificationMemo);
 const changed=structuredClone(signal);changed.entryTiming.liquidityPass=false;b.entryQualificationMemo.register(config,[{signals:[changed]}]);assert.equal(native.c1AccountRankEligible(changed,config),false);
 current=a;assert.equal(native.c1AccountRankEligible(signal,config),true);current=null;assert.equal(native.c1AccountRankEligible(changed,config),false,'No context keeps literal path');checks+=3;
}
const hash=f=>crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const r={contract:'independent-r6-immutable-entry-qualification-memo-probe-v2',passed:true,scope:'Pure current registered immutable memo and actual native caller. No account/provider API, historical model, monetary replay or private source read.',comparisons,checks,
 supersedesOperationalUseOf:'independent-entry-memo-qualification-v1 (correct snapshot implementation, abandoned due measured slowdown)',sourcePins:['lib/c1EntryQualificationMemo.js','lib/c1R6NativeSimulator.js','lib/c1WeeklyDispatch.js','tools/generate-c1-r6-native.cjs'].map(p=>({path:path.join(root,p),sha256:hash(path.join(root,p))})),
 assertions:['Original literal equality under all dependency fields and typed primitives','Registered dependencies immutable; new clones re-evaluate','Slippage writable; riskPlan internals untouched','Mutable/unregistered, accessor and nonprimitive fallback remain literal','Two genuine registered request contexts own distinct private caches'],
 exclusions:['Does not replace full actual handler economic before/after conformance','Does not measure production response latency or authenticate production screen'],scriptSHA256:hash(__filename),peakRSSBytes:process.resourceUsage().maxRSS*1024};
fs.writeFileSync(out,JSON.stringify(r,null,2)+'\n');console.log(JSON.stringify({path:out,sha256:hash(out),passed:true,comparisons,checks,peakRSSBytes:r.peakRSSBytes}));
