// Invented operational workload, never market-history/performance evidence.
// Reuses the real500-peer compiler/certificate +actual account handler fixture.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict'),{createRequire}=require('node:module');
function createR6RefreshWorkload({heldQuoteCount=2}={}){
 const root=process.cwd(),source=require('../c1-r6-source-certificate-regression.cjs');
 assert.equal(source.book.model.sessions.length,1,'One workload owns this fresh fixture process');
 const dates=source.histories.SPY.map(p=>p.date).slice(-53),last=source.book.model.sessions[0],lastCapture=source.book.captures.at(-1);
 const sessions=dates.map(date=>date===source.date?last:{...last,date,decisionAt:date+'T21:00:00.000Z',prices:last.prices.map(row=>({...row,date})),
  signals:last.signals.map(row=>({...row,entryTiming:{...row.entryTiming,asOf:date}})),positionSignals:last.positionSignals.map(row=>({...row,entryTiming:{...row.entryTiming,asOf:date}}))});
 for(const book of [source.book,source.legacy]){book.model={...book.model,sessions};book.captures=[...dates.slice(0,-1).map(date=>({sessionDate:date,hash:'invented-operational-'+date,observedAt:date+'T21:00:00.000Z'})),lastCapture];}
 const file=path.join(root,'tools/fixtures/c1-r6-live-workflow-api.cjs');let text=fs.readFileSync(file,'utf8');
 const pairs=[
  ['book:source.book,now:new Date(source.observedAt)','book:{...source.book,model:{...source.book.model,sessions:source.book.model.sessions.slice(0,1)}},now:new Date(source.book.model.sessions[0].decisionAt)'],
  ['openedAt:source.date','openedAt:source.book.model.sessions[0].date'],
  [' stored.brokerageCash=',' stored.records=source.book.model.sessions.slice(1).map(s=>({date:s.date,complete:true,fills:[]}));stored.sourceHashes=source.book.captures.map(c=>({date:c.sessionDate,hash:c.hash}));\n stored.brokerageCash='],
 ];
 for(const [before,after]of pairs){assert.equal(text.split(before).length,2,'Exact invented workload input seam');text=text.replace(before,after);}
 const module={exports:{}};vm.runInThisContext('(function(require,module){'+text+'\n})',{filename:file})(createRequire(file),module);
 const api=module.exports.createR6WorkflowApi();api.fixture.setSourcePending(false);
 for(let i=0;i<heldQuoteCount-2;i++)api.fixture.portfolio.push({symbol:'T'+i,role:'Core',shares:1,avgCost:100,openedAt:dates[0]});
 return api;
}
module.exports={createR6RefreshWorkload};
