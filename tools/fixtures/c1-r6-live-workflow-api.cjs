// Actual production handlers; all market, portfolio and storage inputs invented.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const {currentEventEvidenceFor}=require('./c1-trading-workflow.cjs'),{createPortfolioSyncMemory}=require('./c1-portfolio-sync-memory.cjs');
const source=require('../c1-r6-source-certificate-regression.cjs'),clone=x=>JSON.parse(JSON.stringify(x));
function createR6WorkflowApi(){
 const root=process.cwd(),loader=source.loader,service=loader.load('lib/c1AccountService.js'),boundary=loader.load('lib/c1WeeklyAccountBoundary.js');
 let now=new Date('2026-11-30T15:00:00.000Z'),pending=true,writes=0,etag='"r6-old-account"',stored;
 const mark=source.input.session.prices.find(row=>row.symbol==='T496').close;
 const swing=[{symbol:'T496',role:'Swing',shares:10,avgCost:mark,openedAt:source.date},{symbol:'CASH',role:'Swing',shares:35000-10*mark,avgCost:1}],signature=loader.load('lib/portfolioGovernor.js').portfolioCompositionSignature(swing);
 stored=service.adoptC1Account({portfolio:swing,capitalRecord:{version:2,highWater:35000,portfolioSignature:signature,reconciliationRequired:false},book:source.book,now:new Date(source.observedAt)});
 stored.brokerageCash={balance:Math.floor((35000-10*mark)*100)/100,observedAt:'2026-11-30T14:30:00.000Z',source:'manual-broker-balance'};
 const key='offline_workflow_fixture_key_000001',prices={},state={portfolioRecord:{portfolio:[...swing,{symbol:'CORC',role:'Core',shares:5,avgCost:100,openedAt:'2026-11-20'}],etag:'"r6-portfolio-old"'},get now(){return now;}};
 const fixture={root,loader,get account(){return boundary.decodeC1WeeklyAccount(stored);},get portfolio(){return state.portfolioRecord.portfolio;},get book(){return pending?source.legacy:source.book;},
  get now(){return now;},set now(value){now=new Date(value);},get writes(){return writes;},setSourcePending(value){pending=value;},advance(){now=new Date(now.getTime()+100);},setCash(balance){stored=boundary.encodeC1WeeklyAccount(service.updateC1BrokerageCash({account:fixture.account,brokerageCash:balance,expectedRevision:fixture.account.revision,now}));},
  setTemporaryQqqLedger(value){stored={...stored,r6TemporaryQqq:clone(value)};},
  setQuote(symbol,price){prices[symbol]=price;},setEventEvidence(value){fixture.eventOverride=value;},setOpeningFailure(value){fixture.openingFailure=value;},
  opening(){const nativeQuotes=source.book.weeklySourceCertificates[0].supplement.nativeQuotes.map(row=>({...row,date:'2026-11-30',asOf:'2026-11-30',sourceEndpoint:'batch-quote',sourceObservedAt:now.toISOString()}));return {date:'2026-11-30',universeSymbols:clone(source.input.session.universeSymbols),corporateActions:[],nativeQuotes,
    prices:source.input.session.prices.map(row=>{const q=nativeQuotes.find(p=>p.symbol===row.symbol);return {...row,date:'2026-11-30',open:q?.open??row.close,observedPrice:prices[row.symbol]??q?.open??row.close,observedAt:now.toISOString()};}),receipt:{provider:'FMP',observedAt:now.toISOString(),membershipCheckedTwice:true,previousAdjustedClosesUnchanged:true},currentEventEvidence:fixture.eventOverride??currentEventEvidenceFor(source.members.map(row=>row.symbol),now)};},
  screenRows(){return source.input.session.positionSignals.map(row=>{const price=prices[row.symbol]??source.book.weeklySourceCertificates[0].supplement.nativeQuotes.find(q=>q.symbol===row.symbol).open;return {...row,price,timestamp:now.getTime()/1000,
   _fmpQuoteCache:'live',_fmpQuoteProvider:'FMP',_fmpQuoteEndpoint:'quote',_fmpQuoteFetchedAt:now.toISOString(),_fmpQuoteObservation:{provider:'FMP',endpoint:'stable/quote',symbol:row.symbol,price,timestamp:now.getTime()/1000,fetchedAt:now.toISOString()},
   eventRisk:{status:'Clear'},recommendation:{expertDecision:{metrics:{quoteFreshnessPass:true}}}};});}};
 const never=()=>{throw Error('No real provider or storage in R6 browser rehearsal');},file=path.resolve('pages/api/c1-account.js'),imports={};
 const text=fs.readFileSync(file,'utf8').replace(/import\s*{([^}]+)}\s*from\s*['"]([^'"]+)['"];?/g,(_,names,request)=>{const values=request==='@vercel/blob'?{get:never,put:never}:request.endsWith('c1DatedBookStore')?{readStoredC1DatedBook:never}:request.endsWith('c1OwnerAccess')?require('../c1-owner-access-extraction.cjs').ownerAccessFixture():loader.load(request,file);for(const name of names.split(',').map(x=>x.trim())){assert(name in values,name);imports[name]=values[name];}return '';}).replace(/export const /g,'const ').replace(/export function /g,'function ').replace('export default createC1AccountHandler();','globalThis.factory=createC1AccountHandler;');
 const box={...imports,Date,Response,process:{env:{}},console};vm.createContext(box);vm.runInContext(text,box,{filename:file});
 const handler=box.factory({environment:'test',commit:'a'.repeat(40),clock:()=>now,readBook:async()=>({record:fixture.book}),readPortfolio:async()=>clone(state.portfolioRecord),collectOpening:async()=>{if(fixture.openingFailure)throw Error('Injected opening unavailable');return fixture.opening();},collectHoldings:never,collectRanks:never,
  store:{read:async()=>({record:clone(stored),etag}),write:async(_path,next,expected)=>{assert.equal(expected,etag);stored=clone(next);etag='"r6-account-'+(++writes)+'"';}}});
 const portfolioRequest=createPortfolioSyncMemory({state,loader,key});
 return {fixture,portfolioRequest,key,async request(method,body,authorized=true,query={}){fixture.advance();let status=200,value;const headers={};await handler({method,body,query,headers:authorized?{authorization:'Bearer '+key}:{}},{setHeader(k,v){headers[k]=v;},status(n){status=n;return this;},json(v){value=v;return this;}});return {status,headers,body:{...value,testClock:now.toISOString(),testPortfolio:fixture.portfolio,testScreenRows:fixture.screenRows()}};}};
}
module.exports={createR6WorkflowApi};
