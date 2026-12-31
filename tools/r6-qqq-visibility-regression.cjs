// Exercise the actual Opportunities page bindings with a synthetic stock section.
// No account calls, credentials, market requests or order submissions.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const read=file=>fs.readFileSync(file,'utf8');

function checkVisibility({compile,React,renderToStaticMarkup}){
 const page=read('pages/index.js');
 const start=page.indexOf('    {tab==="opportunities"&&!accountView?.r6TemporaryQqqReview');
 const end=page.indexOf('    {tab==="opportunities"&&cashNotice',start);
 const accountLine=page.split('\n').find(line=>line.includes('&&accountView&&<C1AccountOpportunities '));
 assert(start>=0&&end>start&&accountLine);
 const pageFragment=`import C1AccountOpportunities,{MissingQqqReview} from "../components/C1AccountOpportunities";
  export default function Check({tab="opportunities",accountView,policyName=accountView?"R6":"C1",syncKey=true,accountAbsent=false,availableMarketReview,
    accountResponseVerified=true,accountMatches=true,stopOwnershipCurrent=true,loading=false,reloading=false,accountBusy=false}){
   const portfolio=[],stopPositionRows=[],stocks=[],feedHealth={status:'healthy'},manualRecommendations=null;
   const saveR6TemporaryQqqFill=()=>{throw Error('No fill allowed in this test');};
   const confirmR6MissedBuySecondChance=()=>{};
   const saveR6MissedBuySecondChance=()=>{};
   return <>${page.slice(start,end)}${accountLine}</>;
  }`;
 const imports={
  react:React,
  './R6MissedBuySecondChanceCard':function R6MissedBuySecondChanceCardTestStub(){return null},
  '../lib/c1ScreenEvidence':{c1ScreenEvidenceKey:()=>null},
  '../lib/c1OpportunitiesContract':{joinC1Opportunities:()=>({evidence:{verified:false},projection:{}})},
  './C1AccountOpportunitiesView':{renderC1AccountOpportunitiesView:()=>React.createElement('section',null,'Stock section')}
 };
 function load(name,source){
  const m={exports:{}};
  const resolve=id=>Object.hasOwn(imports,id)?imports[id]:require(id.startsWith('@babel/runtime/')?'next/dist/compiled/'+id:id);
  new Function('require','module','exports','React',compile(source,name))(resolve,m,m.exports,React);
  return m.exports;
 }
 imports['./R6TemporaryQqqCard']=load('R6TemporaryQqqCard.jsx',read('components/R6TemporaryQqqCard.js'));
 imports['../components/C1AccountOpportunities']=load('C1AccountOpportunities.jsx',read('components/C1AccountOpportunities.js'));
 const Page=load('Check.jsx',pageFragment).default;
 const render=(review,extra={})=>renderToStaticMarkup(React.createElement(Page,{accountView:{decision:{},r6TemporaryQqqReview:review},...extra}));
 const card='aria-label="Temporary QQQ rotation"';
 function visible(html,reason,form=false){
  assert.equal(html.split(card).length,2,'Exactly one QQQ status');
  assert.ok(html.includes(reason),reason);
  assert.equal(html.includes('<form'),form);
  if(html.includes('Stock section'))assert(html.indexOf(card)<html.indexOf('Stock section'));
  if(!form)assert.doesNotMatch(html,/<input|<button|Suggested whole shares/);
 }
 visible(render(null),'did not include a QQQ result');
 visible(render(null,{accountView:{decision:{},openingError:'internal test detail'}}),'opening checks did not finish');
 assert(!render(null,{accountView:{decision:{},openingError:'internal test detail'}}).includes('internal test detail'));
 visible(render(null,{accountView:null,availableMarketReview:{}}),'Only market data');
 visible(render(null,{accountView:null}),'saved account review is unavailable');
 for(const busy of ['loading','reloading','accountBusy']){
  const pending=render(null,{[busy]:true});
  visible(pending,'Checking QQQ');
  assert(!pending.includes('Use Reload'));
 }
 for(const options of [{tab:'portfolio'},{policyName:'C1'},{accountView:null,syncKey:false},{accountView:null,accountAbsent:true}])
  assert(!render(null,options).includes(card));
 for(const status of ['blocked','waiting','holding','review-running','failed'])
  visible(render({status,reason:'Checked '+status}),'Checked '+status);
 const entry={status:'actionable',action:'buy-at-open',reason:'Test buy',shares:2};
 visible(render(entry),'Manual entry review',true);
 visible(render({...entry,status:'action-required',action:'sell-at-close'}),'Manual exit action',true);
 visible(render(entry,{accountResponseVerified:false}),'authenticated account review');
 visible(render(entry,{accountMatches:false}),'account synchronization');
 assert(!render(entry,{tab:'portfolio'}).includes(card));
 const inverse=require('./c1-r6-temporary-qqq-inverse.cjs');
 const fixture=require('./fixtures/r6-temporary-qqq-source-inverse.json');
 for(const file of ['components/C1AccountOpportunities.js','pages/index.js']){
  for(const src of [read(file),fs.readFileSync(file)]){
   assert.equal(inverse.blob(inverse.restore(file,src)),fixture.files[file].beforeHash);
   const edited=Buffer.isBuffer(src)?Buffer.concat([src,Buffer.from([0xff])]):src+' ';
   assert.strictEqual(inverse.restore(file,edited),edited,'Unknown edits remain visible');
  }
 }
 console.log('PASS: missing, partial, loading, account gating, QQQ statuses, placement, manual forms and source pins');
}
module.exports=checkVisibility;
if(require.main===module){
 const babel=require('next/dist/compiled/babel/core');
 checkVisibility({React:require('react'),renderToStaticMarkup:require('react-dom/server').renderToStaticMarkup,
  compile:(source,filename)=>babel.transformSync(source,{filename,babelrc:false,configFile:false,
   presets:[[require.resolve('next/babel'),{'preset-env':{modules:'commonjs'},'preset-react':{runtime:'automatic'}}]]}).code});
}
