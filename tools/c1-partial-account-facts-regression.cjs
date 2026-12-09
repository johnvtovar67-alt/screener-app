const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const React=require('react');
const {renderToStaticMarkup}=require('react-dom/server');
const babel=require('next/dist/compiled/babel/core');
const {createResearchModuleLoader}=require('./research-module-loader.cjs');

const loader=createResearchModuleLoader(process.cwd());
const componentFile=path.resolve('components/C1PartialMarketReview.js');
const {code}=babel.transformSync(fs.readFileSync(componentFile,'utf8'),{
  filename:componentFile,babelrc:false,configFile:false,
  presets:[[require.resolve('next/babel'),{'preset-env':{modules:'commonjs'}}]]
});
const at='2026-12-09T17:30:00.000Z';
const Clock=class extends Date{constructor(...args){super(...(args.length?args:[at]));}};
const exportsRecord={exports:{}};
new Function('require','module','exports','Date',code)(name=>
  name.startsWith('../lib/')?loader.load(name,componentFile):
    require(name.startsWith('@babel/runtime/')?'next/dist/compiled/'+name:name),
  exportsRecord,exportsRecord.exports,Clock);
const holdings=[{symbol:'AAA',role:'Swing',shares:3,avgCost:90,openedAt:'2026-12-01'},
  {symbol:'BBB',role:'Core',shares:5,avgCost:100,openedAt:'2026-11-02'}];
const review={sourceSessionDate:'2026-12-08',evaluatedMembers:494,isolatedSymbols:['CCC'],leaders:['AAA'],
  closes:{AAA:96},cashObservation:{balance:0,observedAt:at},
  recordedStops:{sourceSessionDate:'2026-12-07',holdings:[{...holdings[0],levels:[91,94]}]}};
const quote=(position,price)=>{
  const timestamp=Date.parse(at)/1000;
  return {...position,price,timestamp,_fmpQuoteProvider:'FMP',_fmpQuoteEndpoint:'quote',_fmpQuoteCache:'live',
    _fmpQuoteFetchedAt:at,_fmpQuoteObservation:{provider:'FMP',endpoint:'stable/quote',symbol:position.symbol,price,timestamp,fetchedAt:at}};
};
const render=(portfolio,quoteRows)=>renderToStaticMarkup(React.createElement(exportsRecord.exports.default,
  {review,portfolio,portfolioOnly:true,quoteRows})).replace(/<[^>]+>/g,' ');
const rows=[quote(holdings[0],93),quote(holdings[1],95)];
const text=render(holdings,rows);
assert.match(text,/Last Schwab cash balance you entered\s+\$0\.00/);
assert.match(text,/closing price unavailable\s+Verified quote \$95\.00/);
assert.match(text,/Recorded stops on 2026-12-07/);
assert.match(text,/Quote at or below a recorded stop/);
assert.doesNotMatch(text,/portfolio total|Buy [0-9]|Sell [0-9]|Not entered/i);
assert.match(render(holdings,[quote(holdings[0],100)]),/Quote above all recorded stops/);
assert.doesNotMatch(render([{...holdings[0],openedAt:'2026-12-08'},holdings[1]],rows),/Recorded stops on|at or below a recorded stop/);
assert.doesNotMatch(render(holdings,[{...rows[0],stale:true}]),/Verified quote|Quote at or below a recorded stop/);
assert.doesNotMatch(render(holdings,[{...rows[0],price:92}]),/Verified quote|Quote at or below a recorded stop/);
console.log('PASS: partial portfolio renders dated authenticated stops and cash, Core quotes, matching ownership, verified crossings and unavailable observations independently.');
