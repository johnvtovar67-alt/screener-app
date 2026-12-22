// Pin the production storage SDK dependency graph to the reviewed compatible versions.
// Request semantics are exercised separately by blob-consistent-read-regression.cjs.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const parsed=JSON.parse(fs.readFileSync('package-lock.json','utf8'));
const expected={
 'node_modules/@vercel/blob':'3.0.1',
 'node_modules/@vercel/oidc':'6.0.7',
 'node_modules/@vercel/cli-config':'0.6.3',
 'node_modules/zod':'4.6.7',
 'node_modules/semver':'7.8.6',
 'node_modules/cross-spawn':'7.1.2',
};
for(const [entry,version] of Object.entries(expected))assert.equal(parsed.packages[entry]?.version,version,entry+' lockfile version');
assert.equal(parsed.packages['node_modules/@vercel/blob'].dependencies['@vercel/oidc'],'^6.0.4');
assert.equal(parsed.packages['node_modules/@vercel/oidc'].dependencies['@vercel/cli-config'],'0.6.3');
assert.equal(parsed.packages['node_modules/@vercel/cli-config'].dependencies.zod,'^4.6.6');
for(const entry of ['@vercel/blob','@vercel/oidc','@vercel/cli-config','zod','semver','cross-spawn']){
 let directory=path.dirname(require.resolve(entry)),installed;
 while(directory!==path.dirname(directory)){
  const candidate=path.join(directory,'package.json');
  if(fs.existsSync(candidate)){
   const metadata=JSON.parse(fs.readFileSync(candidate,'utf8'));
   if(metadata.name===entry){installed=metadata;break;}
  }
  directory=path.dirname(directory);
 }
 assert.ok(installed,entry+' installed package metadata');
 assert.equal(installed.version,expected['node_modules/'+entry],entry+' installed version');
}
console.log('PASS: installed storage SDK dependency graph matches the security-reviewed lockfile; Blob transport and ETag semantics are covered by the dedicated synthetic regression.');
