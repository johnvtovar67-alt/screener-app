const assert=require('node:assert/strict'),fs=require('node:fs');
const {ESLint}=require('eslint');
(async()=>{
 const eslint=new ESLint(),file='lib/c1DatedBookStore.js',source=fs.readFileSync(file,'utf8');
 const variants=[
  [source.replace("import {verifyC1FormationMembership} from './c1IndexReconciliation';",""),'verifyC1FormationMembership'],
  [source.replace('latestCompletedMarketSessionDay,marketSessionDistance','latestCompletedMarketSessionDay'),'marketSessionDistance'],
  [source.replace("import {verifyC1FormationMembership} from './c1IndexReconciliation';","import {nonexistentExport as verifyC1FormationMembership} from './c1IndexReconciliation';"),'Missing export'],
  [source+"\nimport './missing-production-dependency';\n",'Unresolved local module']
 ];
 for(const [code,expected] of variants){
  assert.notEqual(code,source);
  const [result]=await eslint.lintText(code,{filePath:file});
  assert(result.messages.some(m=>m.severity===2&&m.message.includes(expected)),expected+' must be detected');
 }
 console.log('PASS static mutation checks: both original missing imports, invalid export and unresolved dependency');
})().catch(e=>{console.error(e);process.exitCode=1;});
