// Run each real-binding journey in a separate process to isolate clocks and I/O fixtures.
const {spawnSync}=require('node:child_process');
for(const file of ['tools/c1-r6-live-account-regression.cjs','tools/r6-holiday-journey.cjs']){
 const result=spawnSync(process.execPath,['--max-old-space-size=1536',file],{
  stdio:'inherit',env:{...process.env,R6_PRODUCTION_BINDINGS:'1'}
 });
 if(result.error)throw result.error;
 if(result.status!==0)process.exit(result.status||1);
}
