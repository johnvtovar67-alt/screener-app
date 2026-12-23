const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {createResearchModuleLoader}=require('./research-module-loader.cjs');
const owner=createResearchModuleLoader(process.cwd()).load('lib/c1OwnerAccess.js');
let source=fs.readFileSync('pages/api/c1-index-manual-review.js','utf8').replace(/^import .*;\n/gm,'').replace(/export function /g,'function ').replace(/export default createC1IndexManualReviewHandler\(\);/,'');
const box={rejectUnauthorizedC1Owner:owner.rejectUnauthorizedC1Owner,readIndexNoticeHealth:async()=>({}),readC1ManualIndexReviewStatus:async()=>({}),proposeC1ManualIndexReview:async()=>({}),decideC1ManualIndexReview:async()=>({}),Date,process};vm.createContext(box);vm.runInContext(source+';globalThis.api={createC1IndexManualReviewHandler};',box);const api=box.api;
const calls=[],status={targetDate:'2026-12-22',lastVerifiedMembershipDate:'2026-12-21',pending:null,approved:null};
const handler=api.createC1IndexManualReviewHandler({
 status:async()=>status,health:async()=>({status:'degraded',failureCode:'HTTP_403',failureSource:'SP_PRESS',lastAttemptAt:'2026-12-22T20:00:00Z'}),
 propose:async input=>{calls.push(['propose',input]);return{id:'a'.repeat(64),additions:[],removals:[],sectorChanges:[]};},
 decide:async input=>{calls.push(['decide',input]);return{...input,action:input.decision==='approve'?'approved':'rejected'};},
 clock:()=>new Date('2026-12-22T22:30:00Z'),environment:'development',commit:'a'.repeat(40)
});
function response(){return{statusCode:0,headers:{},body:null,setHeader(name,value){this.headers[name]=value;},status(code){this.statusCode=code;return this;},json(value){this.body=value;return this;}};}
(async()=>{
 const missing=response();await handler({method:'GET',headers:{}},missing);assert.equal(missing.statusCode,401);
 const wrong=response();await handler({method:'DELETE',headers:{authorization:'Bearer '+('x'.repeat(40))}},wrong);assert.equal(wrong.statusCode,405);
 const read=response();await handler({method:'GET',headers:{authorization:'Bearer '+('x'.repeat(40))}},read);assert.equal(read.statusCode,200);assert.equal(read.body.indexFailure.code,'HTTP_403');assert.equal(read.headers['Cache-Control'],'no-store');
 const proposed=response();await handler({method:'POST',headers:{authorization:'Bearer '+('x'.repeat(40))},body:{operation:'propose',snapshot:{},changes:[],evidence:[],completenessAttested:true}},proposed);assert.equal(proposed.statusCode,201);assert.equal(calls[0][0],'propose');assert.equal(calls[0][1].completenessAttested,true);
 const approved=response();await handler({method:'POST',headers:{authorization:'Bearer '+('x'.repeat(40))},body:{operation:'approve',proposalId:'a'.repeat(64)}},approved);assert.equal(approved.statusCode,200);assert.equal(calls[1][1].decision,'approve');
 const denied=response();await handler({method:'POST',headers:{authorization:'Bearer '+('x'.repeat(40))},body:{operation:'reject',proposalId:'not-a-digest'}},denied);assert.equal(denied.statusCode,400);
 console.log('PASS: owner authentication, no-store evidence responses, outage reason display, proposal/decision routing, and invalid request rejection.');
})().catch(error=>{console.error(error);process.exitCode=1;});

