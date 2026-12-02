const fs=require('fs');
const vm=require('vm');
const assert=(cond,msg)=>{if(!cond)throw new Error(msg)};

function loadGovernor(){let src=fs.readFileSync('lib/portfolioGovernor.js','utf8').replace(/^import .*$/gm,'').replace(/export function /g,'function ');src+='\nmodule.exports={swingTimeReview};';const sandbox={module:{exports:{}},exports:{},console,Date,Math,Number,String,Object,Array,Set,Map,Boolean,RegExp,marketObservationSessionDay:()=>null};vm.createContext(sandbox);vm.runInContext(src,sandbox,{filename:'lib/portfolioGovernor.js'});return sandbox.module.exports;}
const {swingTimeReview}=loadGovernor();
const now=Date.now();
const iso=d=>new Date(now-d*86400000).toISOString();
let r=swingTimeReview({openedAt:iso(43),gainLossPct:0,tradeSetupScore:50,technicalScore:50,momentumScore:50,relativeStrengthScore:50});
assert(r.stage==='Re-underwrite'&&r.review,'43-day weak swing should be under active re-underwrite');
r=swingTimeReview({openedAt:iso(61),gainLossPct:3,tradeSetupScore:55,technicalScore:60,momentumScore:58,relativeStrengthScore:58});
assert(r.stage==='Long Swing Review'&&r.review,'60+ day mediocre swing must trigger long-swing review');
r=swingTimeReview({openedAt:iso(61),gainLossPct:20,tradeSetupScore:75,technicalScore:70,momentumScore:68,relativeStrengthScore:70});
assert(r.stage==='Long Swing Review'&&!r.review,'60+ day strong winner should not be forced into a sale review');
const page=fs.readFileSync('pages/index.js','utf8');
assert(!page.includes('momentumEvidenceRows')&&!page.includes('Momentum Evidence'),'redundant momentum evidence summary strip must be absent');
assert(page.includes('showMomentumEvidence=s.role==="Swing"&&!CASH.includes(sym(s))'),'momentum evidence must be scoped to Swing securities');
assert(!page.includes('stageTone(time.stage)')&&!page.includes('${time.stage} stage'),'duration stages must not be displayed as position evidence');
assert(page.includes('type="date" value={openedDate}'),'opened-date editor missing');
assert(page.includes('openedAt:openedAtInput||prior?.openedAt||now'),'manual opened date must be able to correct legacy positions');
async function verifyPortfolioTab() {
  const start = page.indexOf('async function openTab(');
  const end = page.indexOf('async function handleReload(', start);
  assert(start >= 0 && end > start, 'Portfolio tab handler must be present');
  const opened = new Set();
  let analyses = 0;
  const shared = {current: null};
  const open = vm.runInNewContext('(' + page.slice(start, end).trim() + ')', {
    setTab() {}, setErr() {}, manualVerificationPass: {}, openedTabs: {current: opened},
    sharedHomeLoad: shared, portfolio: [{}], analyze() { analyses++; }
  });
  shared.current = Promise.resolve().then(() => opened.add('portfolio'));
  await open('portfolio');
  assert(analyses === 0, 'Switching during a shared review must reuse the result');
  await open('portfolio');
  assert(analyses === 0, 'Reopening the prepared Portfolio must reuse its analysis');
  opened.clear();
  shared.current = null;
  await open('portfolio');
  await open('portfolio');
  assert(analyses === 1, 'Portfolio without a shared review must analyze exactly once');
}
verifyPortfolioTab().catch(error => { console.error(error); process.exitCode = 1; });
assert(!page.includes('if(tab==="portfolio"&&portfolio.length>0)void analyze()'),'portfolio edits must not silently re-run analysis');
assert(page.includes('portfolioAnalyzedAt')&&page.includes('Analysis updated'),'Portfolio must show its device-specific analysis timestamp');
const app=fs.readFileSync('pages/_app.js','utf8');
assert(app.includes('data-version-stamp')&&!app.includes('position:"fixed",right:8,bottom:6'),'mobile version stamp must scroll with the page instead of covering content');
assert(page.includes('/api/entry-timing?symbols=')&&page.includes('timingBySymbol'),'Portfolio analysis must attach historical timing to every held non-cash symbol');
const timingApi=fs.readFileSync('pages/api/entry-timing.js','utf8');
assert(timingApi.includes('.slice(0,25)')&&timingApi.includes('fetchEntryTimingMap(symbols)'),'Portfolio timing requests must remain bounded and use the stable shared timing engine');
console.log('TIME REVIEW UI PASS: existing aging/risk rules and winner protection preserved; momentum evidence remains on Swing rows without the redundant summary strip.');
