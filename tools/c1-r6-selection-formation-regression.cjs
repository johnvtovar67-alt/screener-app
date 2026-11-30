const assert=require('node:assert/strict'),fs=require('node:fs'),crypto=require('node:crypto');
const {createResearchModuleLoader}=require('./research-module-loader.cjs');
const loader=createResearchModuleLoader(),formation=loader.load('lib/c1WeeklyFormation.js');
const fixture=require('./fixtures/c1-r6-formation-golden-v1.json');
assert(fixture.inventedOnly&&fixture.marketOrNativeModels===0);
assert.equal(crypto.createHash('sha256').update(fs.readFileSync('tools/fixtures/c1-r6-accepted/formation.py')).digest('hex'),fixture.originalSourceSHA256);
const clone=x=>JSON.parse(JSON.stringify(x)),bounds=formation.c1WeeklyFormationBounds(fixture.sourceDate,fixture.dates);
for(const test of fixture.cases){
 const bars=fixture.dates.map((date,i)=>({date,close:test.prices[i],qualified:test.qualified[i]}));
 const result=formation.c1WeeklyFormationFacts({symbol:'AAA',bounds,dates:fixture.dates,bars,qualified:(row,date)=>row?.date===date&&row.qualified===true});
 const expected=clone(test.expected),actual=clone(result);
 assert.equal(actual.available,expected.available,test.name);assert.equal(actual.reason,expected.reason,test.name);
 for(const key of ['formationReturn','rSquared']){
  if(expected[key]===null)assert.equal(actual[key],null,test.name+':'+key);
  else assert(Math.abs(actual[key]-expected[key])<=256*Number.EPSILON*Math.max(1,Math.abs(expected[key])),test.name+':'+key);
  delete actual[key];delete expected[key];
 }
 assert.deepEqual(actual,expected,test.name+' all source bounds/counts/coordinate facts');
}
const before=clone(fixture),futureDate='2026-11-30',dates=[...fixture.dates,futureDate],base=fixture.cases[0],bars=fixture.dates.map((date,i)=>({date,close:base.prices[i],qualified:true}));
const first=formation.c1WeeklyFormationFacts({symbol:'AAA',bounds,dates,bars,qualified:row=>row?.qualified===true});
bars.push({date:futureDate,close:999999999,qualified:false});
assert.deepEqual(clone(formation.c1WeeklyFormationFacts({symbol:'AAA',bounds,dates,bars,qualified:row=>row?.qualified===true})),clone(first),'Future opening price/qualification cannot alter prior-month formation');
assert.deepEqual(fixture,before,'Golden inputs immutable');
require('node:child_process').execFileSync(process.execPath,['tools/generate-c1-r6-selection.cjs','--check'],{stdio:'inherit'});
console.log('PASS: exact accepted source transport; seven independent Python formation cases and no-future-D boundary.');
