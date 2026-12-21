const assert=require('node:assert/strict');
const {createOperationalModuleLoader}=require('./fixtures/c1-operational-modules.cjs');
const {createC1IndexReadinessHandler}=createOperationalModuleLoader(process.cwd()).load('pages/api/c1-index-readiness.js');
const now=new Date('2026-12-21T19:00:00Z'),commit='a'.repeat(40);
async function run(read,method='GET'){
 const result={headers:{},statusCode:200,setHeader(k,v){this.headers[k]=v;},status(n){this.statusCode=n;return this;},json(body){this.body=body;return this;}};
 await createC1IndexReadinessHandler({read,clock:()=>now,commit})({method},result);return result;
}
(async()=>{
 let calls=0;
 const denied=await run(async()=>{calls++;},'POST');assert.equal(denied.statusCode,405);assert.equal(calls,0);
 const healthy=await run(async()=>({status:'healthy',lastSuccessAt:now.toISOString(),lastAttemptAt:now.toISOString(),secret:'hidden'}));
 assert.equal(healthy.body.status,'healthy');assert.equal(healthy.body.executable,false);assert(!JSON.stringify(healthy.body).includes('hidden'));
 const fail=await run(async()=>({status:'degraded',failureCode:'HTTP_403',failureSource:'WIRE_ARCHIVE',raw:'private'}));
 assert.equal(fail.body.failureCode,'HTTP_403');assert.equal(fail.body.failureSource,'WIRE_ARCHIVE');assert(!JSON.stringify(fail.body).includes('private'));
 const bad=await run(async()=>({status:'arbitrary',failureCode:'secret'}));assert.equal(bad.body.status,'unavailable');assert.equal(bad.body.failureCode,null);
 const outage=await run(async()=>{throw Error('private');});assert.equal(outage.body.status,'unavailable');
 console.log('PASS read-only index readiness, error isolation and redaction');
})().catch(e=>{console.error(e);process.exitCode=1});
