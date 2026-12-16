const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto'),cp=require('node:child_process'),vm=require('node:vm');
const root=process.cwd(),nativeFile=root+'/lib/c1R6NativeSimulator.js',files=['lib/c1EntryQualificationMemo.js','lib/c1R6NativeSimulator.js','tools/generate-c1-r6-native.cjs'];
function pin(p){const b=fs.readFileSync(p);return {file:p,sha256:crypto.createHash('sha256').update(b).digest('hex'),bytes:b.length};}
const sourcePins=files.map(f=>pin(path.join(root,f))),{createResearchModuleLoader}=require(root+'/tools/research-module-loader.cjs'),loader=createResearchModuleLoader(root),read=fs.readFileSync;let native,adapterCount=0;
try{fs.readFileSync=function(f,...args){const s=read.call(fs,f,...args);if(path.resolve(String(f))===nativeFile&&typeof s==='string'){adapterCount++;return s+'\nexport {researchRank,symbolOf,entrySignalPool,crossSectionalRankContext,__c1R6RankContext,__c1R6RankedPool};\n';}return s;};native=loader.load('lib/c1R6NativeSimulator.js');}finally{fs.readFileSync=read;}
assert.equal(adapterCount,1);const M=loader.load('lib/c1EntryQualificationMemo.js'),options=loader.load('lib/c1FrozenOptions.js').C1_FROZEN_OPTIONS;
const source=fs.readFileSync(nativeFile,'utf8'),prior=fs.readFileSync(root+'/tools/fixtures/c1-r6-native-accepted/c1RecentMomentumChallengerSimulator.js','utf8');
for(const [start,end]of[['function researchRank(','\nfunction crossSectionalRankContext('],['function crossSectionalRankContext(','\nfunction expandedResearchSource('],['function entrySignalPool(','\nfunction observedDollarVolume(']])assert.equal(source.slice(source.indexOf(start),source.indexOf(end)),prior.slice(prior.indexOf(start),prior.indexOf(end)));
let checks=0,parities=0;const evidence=[];
function eq(a,b){if(a===null||b===null||typeof a!=='object'||typeof b!=='object'){assert(Object.is(a,b));return;}assert.deepEqual(Reflect.ownKeys(a),Reflect.ownKeys(b));for(const k of Reflect.ownKeys(a))eq(a[k],b[k]);}
function poolEq(a,b){assert.equal(a.length,b.length);for(let i=0;i<a.length;i++)assert.equal(a[i],b[i]);parities++;}
const cfg=(extra={})=>({...options.base,...extra,blockedSymbols:extra.blockedSymbols||[...options.base.blockedSymbols]});
const row=(symbol,momentum=50,sector='Technology')=>({symbol,sector,price:100,researchNativePrice:100,avgVolume:1e7,entryTiming:{available:true,liquidityPass:true,averageDollarVolume20:1e9,alpha60VsSpy:4,alpha120VsSpy:5,alpha120VsQqq:3},researchFactors:{momentumPercentile:momentum,qualityPercentile:40,factorCoverage:1,volatility60Pct:20,return5:3,return20:8},riskPlan:{invalidationPrice:90}});
const frame=rows=>({date:'2026-11-27',signals:rows,positionSignals:[]});
const block=c=>new Set(c.blockedSymbols.map(native.symbolOf));
const literalContext=(s,c)=>native.crossSectionalRankContext(native.entrySignalPool(s,c));
const literalPool=(s,c,b,x)=>native.entrySignalPool(s,c).filter(v=>native.c1AccountRankEligible(v,c)&&!b.has(native.symbolOf(v))).sort((a,z)=>native.researchRank(z,c,x)-native.researchRank(a,c,x)||native.symbolOf(a).localeCompare(native.symbolOf(z)));
function use(m,s,c,b=block(c)){const x=m.sourceRankContext(s,c,()=>literalContext(s,c));eq(x,literalContext(s,c));parities++;const p=m.sourceRankedPool(s,c,b,()=>literalPool(s,c,b,x));poolEq(p,literalPool(s,c,b,x));return {x,p};}
{
 const rows=Array.from({length:32},(_,i)=>row(i===0?'MSTR':'T'+i,((i*197)%503)/5,['Tech','Finance','Energy','Health'][i%4]));rows[1].entryTiming.averageDollarVolume20=1;rows[2].researchNativePrice=null;const s=frame(rows),c=cfg(),m=M.createC1EntryQualificationMemo();m.register(c,[s]);const first=use(m,s,c);assert(Object.isFrozen(s.signals)&&Object.isFrozen(s.positionSignals));assert(first.x.observedSignals>literalContext({signals:first.p,positionSignals:[]},c).observedSignals,'Original full context must precede hard/static filtering');
 const expected=literalContext(s,c);first.x.observedSignals=-999;first.x.sectorMomentumPercentileBySymbol.T1=-999;first.x.sectorLeadershipBySymbol.T1=-999;first.p.pop();const second=use(m,s,c);eq(second.x,expected);assert.notEqual(first.x,second.x);assert.notEqual(first.x.sectorMomentumPercentileBySymbol,second.x.sectorMomentumPercentileBySymbol);assert.notEqual(first.p,second.p);assert(m.sourceRankCounts.contextHits>0&&m.sourceRankCounts.poolHits>0);checks+=5;evidence.push({case:'full-before-filter-context-and-fresh-results',passed:true,counts:{...m.sourceRankCounts}});
 const stricter=cfg({minimumPrice:101});m.register(stricter,[s]);assert.equal(use(m,s,stricter).p.length,0);const differentStatic=cfg({blockedSymbols:['T3']});m.register(differentStatic,[s]);const p=use(m,s,differentStatic).p;assert(!p.some(r=>r.symbol==='T3'));assert(p.some(r=>r.symbol==='MSTR'));checks+=2;
 const beforeHits=m.sourceRankCounts.poolHits,actualBlocks=new Set([...block(c),'T4']);use(m,s,c,actualBlocks);actualBlocks.delete('T4');actualBlocks.add('T5');use(m,s,c,actualBlocks);assert.equal(m.sourceRankCounts.poolHits,beforeHits);checks++;evidence.push({case:'hard-config-static-block-key-and-dynamic-block-mismatch',passed:true});
}
{
 const c=cfg(),m=M.createC1EntryQualificationMemo(),a=row('AAA',10),z=row('ZZZ',90),s=frame([a,z]);m.register(c,[s]);use(m,s,c);const reordered={...s,signals:[z,a]};m.register(c,[reordered]);use(m,reordered,c);assert.equal(m.sourceRankCounts.poolMisses,2);const revised=row('AAA',99),s2=frame([revised,z]);m.register(c,[s2]);assert.equal(use(m,s2,c).p[0],revised);assert.equal(m.sourceRankCounts.poolMisses,3);checks+=2;evidence.push({case:'new-reordered-split-or-revised-array-identities-miss',passed:true});
}
{
 const c=cfg(),m=M.createC1EntryQualificationMemo(),s={date:'2026-11-27',positionSignals:[row('AAA',1),row('BBB',40)],signals:[row('AAA',90),row('CCC',50)]};m.register(c,[s]);assert.equal(use(m,s,c).p[0],s.signals[0]);const variant={...s,positionSignals:[s.positionSignals[1],s.positionSignals[0]]};m.register(c,[variant]);use(m,variant,c);assert.equal(m.sourceRankCounts.poolMisses,2);checks++;evidence.push({case:'ordered-union-last-source-row-priority-retained',passed:true});
}
for(const kind of['factor-accessor','factor-object','symbol-accessor','custom-row-prototype','own-iterator','own-filter','own-constructor','sparse-array','index-accessor','custom-array-prototype']){
 const c=cfg(),m=M.createC1EntryQualificationMemo(),a=row('AAA',10),b=row('BBB',90);let sector='Tech',symbol='AAA',omit=false,replacement=a;const s=frame([a,b]);
 if(kind==='factor-accessor'){delete a.sector;Object.defineProperty(a,'factor',{enumerable:true,configurable:true,get:()=>sector});}
 if(kind==='factor-object'){delete a.sector;a.factor={toString:()=>sector};}
 if(kind==='symbol-accessor')Object.defineProperty(a,'symbol',{enumerable:true,configurable:true,get:()=>symbol});
 if(kind==='custom-row-prototype')Object.setPrototypeOf(a,{extra:true});
 if(kind==='own-iterator')Object.defineProperty(s.signals,Symbol.iterator,{value:function*(){yield a;if(!omit)yield b;},configurable:true});
 if(kind==='own-filter')Object.defineProperty(s.signals,'filter',{value:function(fn){return Array.prototype.filter.call(this,fn);},configurable:true});
 if(kind==='own-constructor')Object.defineProperty(s.signals,'constructor',{value:function Custom(){},configurable:true});
 if(kind==='sparse-array'){s.signals=[a,,b];}
 if(kind==='index-accessor')Object.defineProperty(s.signals,'0',{enumerable:true,configurable:true,get:()=>replacement});
 if(kind==='custom-array-prototype'){class Custom extends Array{}s.signals=Custom.from([a,b]);}
 m.register(c,[s]);use(m,s,c);sector='Finance';symbol='ZZZ';omit=true;replacement=row('CCC',99);use(m,s,c);assert.equal(m.sourceRankCounts.contextHits,0,kind);assert.equal(m.sourceRankCounts.poolHits,0,kind);checks++;evidence.push({case:kind+'-fallback',passed:true});
}
{
 const foreign=vm.runInNewContext('({date:"2026-11-27",signals:[{symbol:"AAA",sector:"Tech",price:100,researchNativePrice:100,avgVolume:10000000,entryTiming:{available:true,liquidityPass:true,averageDollarVolume20:1000000000,alpha60VsSpy:4,alpha120VsSpy:5,alpha120VsQqq:3},researchFactors:{momentumPercentile:20,qualityPercentile:40,factorCoverage:1,volatility60Pct:20,return5:3,return20:8}}],positionSignals:[]})');const c=cfg(),m=M.createC1EntryQualificationMemo();m.register(c,[foreign]);use(m,foreign,c);use(m,foreign,c);assert.equal(m.sourceRankCounts.contextHits,1);assert.equal(m.sourceRankCounts.poolHits,1);checks++;evidence.push({case:'genuine-foreign-native-realm-is-admitted-with-real-hits',passed:true,counts:m.sourceRankCounts});
}
{
 const proto={};Object.defineProperty(proto,'constructor',{value:function Object(){}});proto.constructor.prototype=proto;proto.constructor.toString=()=> 'function Object() { [native code] }';const a=row('AAA');Object.setPrototypeOf(a,proto);const s=frame([a]),c=cfg(),m=M.createC1EntryQualificationMemo();m.register(c,[s]);use(m,s,c);use(m,s,c);assert.equal(m.sourceRankCounts.poolHits,0);checks++;evidence.push({case:'forged-native-constructor-rejected',passed:true});
}
{
 const a=Object.assign(Object.create(null),row('AAA'));a.entryTiming=Object.assign(Object.create(null),a.entryTiming);a.researchFactors=Object.assign(Object.create(null),a.researchFactors);const s=Object.assign(Object.create(null),frame([a])),c=cfg(),m=M.createC1EntryQualificationMemo();m.register(c,[s]);use(m,s,c);use(m,s,c);assert.equal(m.sourceRankCounts.poolHits,1);checks++;evidence.push({case:'null-prototype-records-with-own-data-admitted',passed:true});
}
{
 const c=cfg();Object.freeze(c.blockedSymbols);Object.freeze(c);const s=frame([row('AAA')]),m=M.createC1EntryQualificationMemo();assert.doesNotThrow(()=>m.register(c,[s]));use(m,s,c);use(m,s,c);assert.equal(m.sourceRankCounts.poolHits,1);checks++;evidence.push({case:'already-frozen-config-does-not-gain-exception',passed:true});
}
{
 const m=M.createC1EntryQualificationMemo(),marker={literal:true};for(const config of[null,undefined,{},cfg({researchRankMode:'quality-only'})]){assert.equal(m.sourceRankContext({},config,()=>marker),marker);assert.equal(m.sourceRankedPool({},config,null,()=>marker),marker);}const c=cfg({researchRankMode:'quality-only'}),s=frame([row('AAA')]);m.register(c,[s]);use(m,s,c);use(m,s,c);assert.equal(m.sourceRankCounts.poolHits,0);checks++;evidence.push({case:'unknown-unregistered-and-other-mode-fallback',passed:true});
}
{
 const c=cfg(),s=frame([row('AAA')]),m=M.createC1EntryQualificationMemo();m.register(c,[s]);let x=0,p=0;for(let i=0;i<2;i++){assert.throws(()=>m.sourceRankContext(s,c,()=>{x++;throw Error('context-failed');}),/context-failed/);assert.throws(()=>m.sourceRankedPool(s,c,block(c),()=>{p++;throw Error('pool-failed');}),/pool-failed/);}assert.equal(x,2);assert.equal(p,2);use(m,s,c);checks++;evidence.push({case:'failed-builders-never-memoize-partial-results',passed:true});
}
{
 const c=cfg(),blockedRow=row('MSTR',90),s=frame([blockedRow,row('AAA',20)]),m=M.createC1EntryQualificationMemo();m.register(c,[s]);const b=block(c),x=literalContext(s,c);let blockedScores=0;
 const build=()=>native.entrySignalPool(s,c).filter(v=>native.c1AccountRankEligible(v,c)&&!b.has(native.symbolOf(v))).sort((a,z)=>{if(a===blockedRow||z===blockedRow){blockedScores++;throw Error('blocked rank evaluated');}return native.researchRank(z,c,x)-native.researchRank(a,c,x)||native.symbolOf(a).localeCompare(native.symbolOf(z));});poolEq(m.sourceRankedPool(s,c,b,build),build());assert.equal(blockedScores,0);checks++;evidence.push({case:'static-blocking-before-sort-exception-order-retained',passed:true});
}
{
 const dispatch=loader.load('lib/c1WeeklyDispatch.js');let current=null;dispatch.installC1WeeklyContextReader(()=>current);const a=dispatch.registerC1WeeklyContext({entryQualificationMemo:M.createC1EntryQualificationMemo()}),b=dispatch.registerC1WeeklyContext({entryQualificationMemo:M.createC1EntryQualificationMemo()}),s=frame([row('AAA',20),row('BBB',80)]),c=cfg();for(const ctx of[a,b])ctx.entryQualificationMemo.register(c,[s]);let builds=0;const build=()=>{builds++;return literalContext(s,c);};current=a;native.__c1R6RankContext(s,c,build);current=b;native.__c1R6RankContext(s,c,build);current=a;native.__c1R6RankContext(s,c,build);assert.equal(builds,2);assert.equal(a.entryQualificationMemo.sourceRankCounts.contextHits,1);assert.equal(b.entryQualificationMemo.sourceRankCounts.contextHits,0);current=null;native.__c1R6RankContext(s,c,build);assert.equal(builds,3);checks++;evidence.push({case:'actual-generated-private-context-caller-two-request-isolation-and-no-context-fallback',passed:true});
}
{
 const {registerC1PublicHistory}=loader.load('lib/c1R6PublicHistory.js');
 const freeze=value=>{if(value&&typeof value==='object'){Object.values(value).forEach(freeze);Object.freeze(value);}return value;};
 const enroll=s=>{registerC1PublicHistory(freeze({universe:'sp500',model:{sessions:[s]}}));return s;};
 const published=enroll(frame(Array.from({length:32},(_,i)=>row(i===0?'MSTR':'T'+i,100-i))));
 function request(session,c=cfg(),b=block(c),hits=0){
  const memo=M.createC1EntryQualificationMemo();
  memo.register(c,[session]);
  const result=use(memo,session,c,b);
  assert.equal(memo.sourceRankCounts.poolHits,hits);
  return {memo,...result};
 }
 const first=request(published);
 const reader=M.createC1EntryQualificationMemo({readOnlyContext:true}),config=cfg();
 reader.register(config,[published]);
 const result=use(reader,published,config);
 assert(Object.isFrozen(result.x)&&Object.isFrozen(result.x.sectorMomentumPercentileBySymbol)&&Object.isFrozen(result.x.sectorLeadershipBySymbol));
 assert.equal(use(reader,published,config).x,result.x);
 first.x.sectorLeadershipBySymbol.T2=-999;first.p.pop();
 const second=request(published, cfg(),block(cfg()),1);
 assert.equal(second.memo.sourceRankCounts.contextHits,1);
 assert.equal(second.p.length,31);
 assert.equal(second.x.sectorLeadershipBySymbol.T2,4);
 assert.equal(request(published,cfg({minimumPrice:101})).p.length,0);
 assert(request(published,cfg({blockedSymbols:['T1']})).p.some(a=>a.symbol==='MSTR'));
 assert(!request(published,cfg(),new Set(['MSTR','T1'])).p.some(a=>a.symbol==='T1'));
 request(published,cfg({minAlpha20VsSpy:undefined}));
 request(published,cfg({minimumQualifiedSessions:2}));
 request(published,cfg({rankedTargetWeights:[.5]}));
 request({...published});
 request(enroll({...published,accountHoldingSignals:[row('HELD')]}));
 const revised=structuredClone(published);revised.signals[1].entryTiming.liquidityPass=false;
 assert.equal(request(enroll(revised)).p[0].symbol,'T2');
 assert.equal(request(published,cfg(),block(cfg()),1).p[0].symbol,'T1');
 // A callback returning any foreign row or extra account fields must not
 // publish them into the pure public cache.
 const untouched=enroll(frame([row('AAA')])),m=M.createC1EntryQualificationMemo(),c=cfg();
 m.register(c,[untouched]);
 m.sourceRankContext(untouched,c,()=>({...literalContext(untouched,c),privateData:{}}));
 m.sourceRankedPool(untouched,c,block(c),()=>[row('UNRELATED')]);
 assert.equal(request(untouched).memo.sourceRankCounts.contextHits,0);
 checks+=14;evidence.push({case:'frozen-public-session-only-across-requests-config-block-revision-overlay-and-output-isolation',passed:true});
}
for(const p of sourcePins)assert.equal(pin(p.file).sha256,p.sha256,'Source changed during probe');
const result={contract:'independent-source-ranking-preparation-reuse-v1',repositoryRegression:true,passed:true,createdAt:new Date().toISOString(),sourcePins,probe:pin(__filename),scope:'Original c13 rank/context/pool bodies checked byte-identical and exposed read-only; new helper plus actual generated private context caller exercised with pure invented frames only. No simulation, account replay, financial arithmetic, provider, market load or performance model.',checks,parities,evidence,limits:['Not actual production account latency evidence.','Missing production F certificate/source state remains unverified.','Pure result reuse only; all actual ownership/cash/stop/cooldown/epoch/forecast/planner state remains uncached.'],peakRSSBytes:process.resourceUsage().maxRSS*1024};
const out=path.join(fs.mkdtempSync(path.join(require('node:os').tmpdir(),'c1-source-ranking-')),'result.json');fs.writeFileSync(out,JSON.stringify(result,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify(pin(out)));
