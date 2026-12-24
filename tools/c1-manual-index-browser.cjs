const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict'),{spawn}=require('node:child_process');
const {waitForBrowserStartup}=require('./c1-browser-startup.cjs');
const out=path.resolve('work/c1-manual-index-browser');fs.mkdirSync(out,{recursive:true});
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms)),syncKey='synthetic_owner_key_for_browser_test_0001';
const proposalId='b'.repeat(64),sourceUrl='https://press.spglobal.com/2026-12-04-s-p-500-changes';
const evidence=[{kind:'sp500-change',url:sourceUrl,publishedDate:'2026-12-04',effectiveDate:'2026-12-22',note:'Official announcement'}];
const proposal={contract:'c1-index-manual-proposal-v1',id:proposalId,targetDate:'2026-12-22',baselineDate:'2026-12-21',memberCount:500,
 additions:[{symbol:'LNG',name:'Cheniere Energy',sector:'Energy',cik:'0000003570'}],removals:[{symbol:'ARE',name:'Alexandria Real Estate',sector:'Real Estate',cik:'0001035443'}],
 sectorChanges:[{symbol:'AAA',from:'Energy',to:'Materials'}],evidence};
async function main(){
 const binary=process.env.C1_BROWSER_BIN||['/usr/bin/google-chrome','/opt/google/chrome/chrome','/usr/bin/chromium'].find(file=>fs.existsSync(file));assert(binary,'Chromium is required for the manual membership browser acceptance.');
 const webpack=require('next/dist/compiled/webpack/webpack');webpack.init();
 await new Promise((resolve,reject)=>webpack.webpack({mode:'development',target:'web',devtool:false,entry:path.resolve('tools/fixtures/c1-index-review-browser.jsx'),
  output:{path:out,filename:'client.js'},resolve:{modules:[path.join(process.cwd(),'node_modules')],alias:{'@babel/runtime':path.join(path.dirname(require.resolve('next/package.json')),'dist/compiled/@babel/runtime')}},
  module:{rules:[{test:/\.jsx?$/,exclude:/node_modules/,use:[{loader:path.join(process.cwd(),'tools/fixtures/c1-normal-refresh-babel-loader.cjs')},{loader:path.join(process.cwd(),'tools/fixtures/c1-normal-refresh-quote-role-loader.cjs')}]}]}}).run((error,stats)=>error?reject(error):stats.hasErrors()?reject(Error(stats.toString({all:false,errors:true}))):resolve()));
 const calls=[],attestations=[];let pending=false,approved=false,rejected=false;
 const server=http.createServer(async(req,res)=>{
  const url=new URL(req.url,'http://127.0.0.1');
  if(url.pathname==='/client.js'){res.writeHead(200,{'content-type':'application/javascript'});return res.end(fs.readFileSync(path.join(out,'client.js')));}
  if(url.pathname==='/favicon.ico'){res.writeHead(204);return res.end();}
  if(url.pathname==='/api/c1-index-manual-review'){
   assert.equal(req.headers.authorization,'Bearer '+syncKey);
   if(req.method==='GET'){
    const review={targetDate:'2026-12-22',lastVerifiedMembershipDate:'2026-12-21',lastFmpObservedAt:'2026-12-22T00:15:00Z',
     baselineUnavailableReason:null,pending:pending?{...proposal,id:proposalId}:null,
     approved:approved?{targetDate:'2026-12-22',approvedAt:'2026-12-22T20:00:00Z',active:true}:null,manualFallbackActive:approved};
    res.writeHead(200,{'content-type':'application/json','cache-control':'no-store'});return res.end(JSON.stringify({contract:'c1-owner-index-membership-review-v1',commit:'a'.repeat(40),review,
     indexFailure:{status:'degraded',code:'HTTP_403',source:'SP_PRESS',lastAttemptAt:'2026-12-22T20:00:00Z',lastSuccessAt:'2026-12-22T00:15:00Z'},executable:false}));
   }
   let raw='';for await(const chunk of req)raw+=chunk;const body=JSON.parse(raw);calls.push(body.operation);if(body.operation==='propose')attestations.push(body.completenessAttested);
   if(body.operation==='propose'){pending=true;res.writeHead(201,{'content-type':'application/json'});return res.end(JSON.stringify({ok:true,proposal,executable:false}));}
   if(body.operation==='approve'){pending=false;approved=true;res.writeHead(200,{'content-type':'application/json'});return res.end(JSON.stringify({ok:true,decision:{action:'approved'},executable:false}));}
   if(body.operation==='reject'){pending=false;approved=false;rejected=true;res.writeHead(200,{'content-type':'application/json'});return res.end(JSON.stringify({ok:true,decision:{action:'rejected'},executable:false}));}
  }
  if(url.pathname==='/'){res.writeHead(200,{'content-type':'text/html'});return res.end('<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"></head><body><div id="root"></div><script>localStorage.setItem("stock_screener_portfolio_sync_key_v1",'+JSON.stringify(syncKey)+');</script><script src="/client.js"></script></body></html>');}
  calls.push('unexpected:'+req.method+url.pathname);res.writeHead(404);res.end('unexpected request');
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const base='http://127.0.0.1:'+server.address().port;
 const profile=fs.mkdtempSync(path.join(out,'chrome-profile-')),log=fs.openSync(path.join(out,'chromium.log'),'w');
 const chrome=spawn(binary,['--headless=new','--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--disable-background-networking','--disable-component-update','--disable-sync','--no-first-run','--no-default-browser-check','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{stdio:['ignore','ignore',log]});
 let socket;
 try{
  const portFile=path.join(profile,'DevToolsActivePort'),startup=await waitForBrowserStartup({process:chrome,isReady:()=>fs.existsSync(portFile),timeoutMs:60000});
  assert(startup.ready,'Chromium startup failed: '+JSON.stringify(startup));
  const [port,endpoint]=fs.readFileSync(portFile,'utf8').trim().split('\n');socket=new WebSocket('ws://127.0.0.1:'+port+endpoint);
  await new Promise((resolve,reject)=>{socket.addEventListener('open',resolve,{once:true});socket.addEventListener('error',reject,{once:true});});
  let serial=0;const pendingMessages=new Map();
  socket.addEventListener('message',event=>{const packet=JSON.parse(event.data);if(packet.id&&pendingMessages.has(packet.id)){const action=pendingMessages.get(packet.id);pendingMessages.delete(packet.id);packet.error?action.reject(Error(JSON.stringify(packet.error))):action.resolve(packet.result);}});
  const send=(method,params={},sessionId)=>new Promise((resolve,reject)=>{const id=++serial;pendingMessages.set(id,{resolve,reject});socket.send(JSON.stringify({id,method,params,...(sessionId?{sessionId}:{})}));});
  const target=await send('Target.createTarget',{url:'about:blank'}),{sessionId}=await send('Target.attachToTarget',{targetId:target.targetId,flatten:true});
  const cdp=(method,params)=>send(method,params,sessionId);await cdp('Page.enable');await cdp('Runtime.enable');await cdp('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
  async function evaluate(expression){const r=await cdp('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw Error(JSON.stringify(r.exceptionDetails));return r.result.value;}
  async function wait(expression,description){const deadline=Date.now()+12000;while(Date.now()<deadline){if(await evaluate('Boolean('+expression+')'))return;await pause(50);}throw Error('Browser wait failed: '+description+'; '+await evaluate('document.body.innerText'));}
  async function click(label){const target=JSON.stringify(label);await evaluate('(()=>{const button=[...document.querySelectorAll("button")].find(item=>item.textContent.trim()==='+target+'&&!item.disabled);if(!button)throw Error("Missing enabled "+'+target+');button.click();})()');}
  await cdp('Page.navigate',{url:base+'/'});await wait('document.querySelector("h1")?.textContent==="Index membership verification"','manual review page');
  await wait('document.body.innerText.includes("HTTP_403")','automation failure reason visible');
  assert((await evaluate('document.body.innerText')).includes('HTTP_403'),'The automation failure reason is visible.');
  assert((await evaluate('document.body.innerText')).includes('2026-12-21'),'The last verified membership date is visible.');
  const snapshot=JSON.stringify({asOfDate:'2026-12-22',sourceUrl:'https://www.spglobal.com/spdji/en/indices/equity/sp-500/',members:Array.from({length:500},(_,i)=>({symbol:'S'+i,name:'Security '+i,sector:'Industrials',cik:String(i+1).padStart(10,'0')}))});
  const snapshotLiteral=JSON.stringify(snapshot);
  await evaluate('(()=>{const field=document.querySelectorAll("textarea")[0];Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,"value").set.call(field,'+snapshotLiteral+');field.dispatchEvent(new Event("input",{bubbles:true}));})()');
  await evaluate('document.querySelector("input[type=checkbox]").click()');
  await click('Validate and propose');await wait('document.body.innerText.includes("Cheniere Energy")&&document.body.innerText.includes("Alexandria Real Estate")','proposed multiple changes and supporting evidence');
  assert((await evaluate('document.body.innerText')).includes('2026-12-22'),'The effective date is visible with its evidence.');
  await click('Approve membership for this session');await wait('document.body.innerText.includes("Owner-confirmed membership is active for this session.")','approved index-only fallback');
  assert((await evaluate('document.documentElement.scrollWidth'))<=390,'The review page fits a mobile-width browser.');
  await click('Validate and propose');await wait('document.body.innerText.includes("Proposed change review")','second review proposal');
  await click('Reject and retain evidence');await wait('document.body.innerText.includes("Proposal rejected and retained in the audit record.")','rejection control');
  assert.deepEqual(calls,['propose','approve','propose','reject']);
  assert.deepEqual(attestations,[true,true]);
  assert.equal(rejected,true);assert(!calls.some(call=>String(call).includes('c1-account')||String(call).includes('portfolio-sync')),'Membership review cannot write financial records.');
  console.log('PASS: mobile Chromium displays FMP failure/date, proposes multiple membership/sector changes with evidence, approves and rejects without account or financial requests.');
 }finally{if(socket)socket.close();chrome.kill();server.close();fs.closeSync(log);}
}
main().catch(error=>{console.error(error);process.exitCode=1;});

