const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto'),cp=require('node:child_process');
const root=process.cwd(),file=path.join(root,'lib/c1R6NativeSimulator.js');
const {createResearchModuleLoader}=require(root+'/tools/research-module-loader.cjs');
const originalRead=fs.readFileSync;let adapters=0,native;
try{fs.readFileSync=function(f,...args){const value=originalRead.call(fs,f,...args);if(path.resolve(String(f))===file&&typeof value==='string'){adapters++;return value+'\nexport {researchRank,symbolOf};\n';}return value;};native=createResearchModuleLoader(root).load('lib/c1R6NativeSimulator.js');}finally{fs.readFileSync=originalRead;}
assert.equal(adapters,1);const M=createResearchModuleLoader(root).load('lib/c1EntryQualificationMemo.js');
const current=fs.readFileSync(file,'utf8'),before=fs.readFileSync(root+'/tools/fixtures/c1-r6-native-accepted/c1RecentMomentumChallengerSimulator.js','utf8');
const rankBody=s=>s.slice(s.indexOf('function researchRank('),s.indexOf('\nfunction crossSectionalRankContext('));assert.equal(rankBody(current),rankBody(before));
const literal=(c,x)=>(a,b)=>native.researchRank(b,c,x)-native.researchRank(a,c,x)||native.symbolOf(a).localeCompare(native.symbolOf(b));
const makeConfig=(mode='momentum-only')=>({researchSignalSource:'price-only',researchRankMode:mode,slippageBps:12,researchRandomSeed:1});
const makeRow=(symbol,momentum)=>({symbol,sector:'Technology',price:100,entryTiming:{available:true},researchFactors:{momentumPercentile:momentum},riskPlan:{invalidationPrice:90}});
const values=[undefined,null,NaN,Infinity,-Infinity,-0,0,1,49.5,50,99.9,100,200,'5','5%','',false,true,1n];
let comparisons=0,checks=0;const proof=[];
function outcome(fn,a,b){try{return {value:fn(a,b)};}catch(e){return {error:e.name+':'+e.message};}}
function sameResult(a,b){assert.equal(a.error,b.error);if(!a.error)assert(Object.is(a.value,b.value));comparisons++;}
{
 const config=makeConfig(),memo=M.createC1EntryQualificationMemo(),rows=values.map((v,i)=>makeRow('T'+String(i).padStart(3,'0'),v));rows.push({symbol:'ABSENT',researchFactors:{},entryTiming:{}});memo.register(config,[{signals:rows}]);const context={date:'2026-11-27'},a=literal(config,context),b=memo.rankComparator(config,context,native.researchRank,native.symbolOf);
 for(const left of rows)for(const right of rows)sameResult(outcome(a,left,right),outcome(b,left,right));
 const inputs=[rows,[...rows].reverse(),[...rows.slice(4),...rows.slice(0,4)],[rows[3],rows[3],...rows]];
 for(const input of inputs)assert.deepEqual(input.slice().sort(a).map(r=>r.symbol),input.slice().sort(memo.rankComparator(config,context,native.researchRank,native.symbolOf)).map(r=>r.symbol));
 assert.equal(Reflect.set(rows[0].researchFactors,'momentumPercentile',99),false);assert.equal(Reflect.set(config,'researchRankMode','quality-only'),false);assert.equal(Reflect.set(config,'slippageBps',2.25),true);assert.equal(Object.isFrozen(rows[0].riskPlan),false);checks+=8;proof.push({case:'typed-MOM-pairs-stable-sort-ties-and-immutable-dependencies',passed:true,rows:rows.length});
}
{
 const config=makeConfig(),memo=M.createC1EntryQualificationMemo(),rows=[makeRow('AAA',Symbol('invalid')),makeRow('BBB',12)];memo.register(config,[{signals:rows}]);const x={};sameResult(outcome(literal(config,x),...rows),outcome(memo.rankComparator(config,x,native.researchRank,native.symbolOf),...rows));checks++;proof.push({case:'literal-numeric-conversion-exception-retained',passed:true});
}
{
 const config=makeConfig(),memo=M.createC1EntryQualificationMemo(),a=makeRow('AAA',10),b=makeRow('BBB',20);const comparator=memo.rankComparator(config,{},native.researchRank,native.symbolOf);sameResult(outcome(literal(config,{}),a,b),outcome(comparator,a,b));a.researchFactors.momentumPercentile=99;sameResult(outcome(literal(config,{}),a,b),outcome(comparator,a,b));assert.equal(memo.rankCounts.hits,0);checks++;proof.push({case:'unregistered-mutable-input-no-cache',passed:true});
}
{
 const config=makeConfig(),memo=M.createC1EntryQualificationMemo();let v=10;const a=makeRow('AAA',0),b=makeRow('BBB',20);Object.defineProperty(a.researchFactors,'momentumPercentile',{enumerable:true,configurable:true,get:()=>v});memo.register(config,[{signals:[a,b]}]);const comparator=memo.rankComparator(config,{},native.researchRank,native.symbolOf);for(const value of[10,90]){v=value;sameResult(outcome(literal(config,{}),a,b),outcome(comparator,a,b));}assert.equal(Object.isFrozen(a),false);checks++;proof.push({case:'MOM-accessor-fallback-sees-current-value',passed:true});
}
{
 const config=makeConfig(),memo=M.createC1EntryQualificationMemo();let v=10;const a=makeRow('AAA',{valueOf:()=>v}),b=makeRow('BBB',20);memo.register(config,[{signals:[a,b]}]);const comparator=memo.rankComparator(config,{},native.researchRank,native.symbolOf);for(const value of[10,90]){v=value;sameResult(outcome(literal(config,{}),a,b),outcome(comparator,a,b));}assert.equal(Object.isFrozen(a),false);checks++;proof.push({case:'nonprimitive-conversion-fallback',passed:true});
}
for(const mode of['weighted','quality-only','random-placebo','filing-inflection']){
 const config=makeConfig(mode),memo=M.createC1EntryQualificationMemo(),a=makeRow('AAA',10),b=makeRow('BBB',20);memo.register(config,[{signals:[a,b]}]);const comparator=memo.rankComparator(config,{},native.researchRank,native.symbolOf);sameResult(outcome(literal(config,{}),a,b),outcome(comparator,a,b));config.researchRandomSeed=2;sameResult(outcome(literal(config,{}),a,b),outcome(comparator,a,b));assert.equal(memo.rankCounts.sorts,0);checks++;}
proof.push({case:'four-other-modes-and-config-mutation-use-literal',passed:true});
{
 const config=makeConfig(),memo=M.createC1EntryQualificationMemo(),a=makeRow('AAA',10),b=makeRow('BBB',20);Object.defineProperty(config,'researchRankMode',{enumerable:true,configurable:true,get:()=> 'momentum-only'});memo.register(config,[{signals:[a,b]}]);sameResult(outcome(literal(config,{}),a,b),outcome(memo.rankComparator(config,{},native.researchRank,native.symbolOf),a,b));assert.equal(memo.rankCounts.sorts,0);checks++;proof.push({case:'rank-mode-accessor-stays-literal',passed:true});
}
{
 const config=makeConfig(),memo=M.createC1EntryQualificationMemo(),a=makeRow('AAA',10),b=makeRow('BBB',20);memo.register(config,[{signals:[a,b]}]);const old=memo.rankComparator(config,{},native.researchRank,native.symbolOf);old(a,b);const priorMisses=memo.rankCounts.misses;
 const revised=structuredClone(a);revised.price=50;revised.researchFactors.momentumPercentile=99;sameResult(outcome(literal(config,{}),revised,b),outcome(old,revised,b));memo.register(config,[{signals:[revised]}]);sameResult(outcome(literal(config,{}),revised,b),outcome(memo.rankComparator(config,{},native.researchRank,native.symbolOf),revised,b));assert(memo.rankCounts.misses>priorMisses);
 const other=M.createC1EntryQualificationMemo();other.register(config,[{signals:[a,b]}]);sameResult(outcome(literal(config,{}),a,b),outcome(other.rankComparator(config,{},native.researchRank,native.symbolOf),a,b));assert.notEqual(other.rankCounts,memo.rankCounts);checks+=3;proof.push({case:'new-split-revision-carriers-and-independent-memo-sorts',passed:true});
}
{
 const config=makeConfig(),memo=M.createC1EntryQualificationMemo(),rows=Array.from({length:500},(_,i)=>makeRow('T'+String(i).padStart(3,'0'),((i*197)%503)/5));memo.register(config,[{signals:rows}]);let calls=0;const rank=(...args)=>{calls++;return native.researchRank(...args);};const cmp=memo.rankComparator(config,{},rank,native.symbolOf),expected=rows.slice().sort(literal(config,{})).map(r=>r.symbol),actual=rows.slice().sort(cmp).map(r=>r.symbol);assert.deepEqual(actual,expected);assert.equal(calls,500);const first=calls;rows.slice().sort(memo.rankComparator(config,{},rank,native.symbolOf));assert.equal(calls-first,500);proof.push({case:'one-score-per-carrier-per-sort-with-full-original-order',passed:true,rows:500,literalRankCallsPerSort:500,rankCounts:memo.rankCounts});checks++;}
function pin(p){const b=fs.readFileSync(p);return {file:p,sha256:crypto.createHash('sha256').update(b).digest('hex'),bytes:b.length};}
const result={contract:'independent-per-sort-literal-momentum-score-reuse-v1',repositoryRegression:true,passed:true,createdAt:new Date().toISOString(),scope:'Pure actual original researchRank and symbolOf via one read-only export adapter; no simulator/account/provider/financial/performance-model execution. Comparison callbacks and full order matched against unchanged literal body fromc13.',sourcePins:['lib/c1EntryQualificationMemo.js','lib/c1R6NativeSimulator.js','tools/generate-c1-r6-native.cjs'].map(f=>pin(path.join(root,f))),probe:pin(__filename),literalRankBodyByteIdenticalToC13:true,comparisons,checks,proof,limitations:['Does not reproduce production70.756s account phase or establish actual live latency improvement.','Does not validate missing productionF source/certificate.','No account-state, pool-membership, continuation, funding or execution result cache was introduced by the reviewed helper.'],peakRSSBytes:process.resourceUsage().maxRSS*1024};
const out=path.join(fs.mkdtempSync(path.join(require('node:os').tmpdir(),'c1-source-ranking-')),'result.json');fs.writeFileSync(out,JSON.stringify(result,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify(pin(out)));
