const fs=require('node:fs'),assert=require('node:assert/strict'),{spawnSync}=require('node:child_process');
if(process.argv.includes('--write')){
 const script=String.raw`
import difflib,hashlib,json,pathlib,subprocess
base='c13ee260de642325d3b267dc1531c0b4153ea007'
def git(*args):return subprocess.run(['git',*args],check=True,stdout=subprocess.PIPE).stdout
def blob(s):
 b=s.encode();return hashlib.sha1(('blob '+str(len(b))+'\0').encode()+b).hexdigest()
files={};added={};basefiles=set(git('ls-tree','-r','--name-only',base,'--','lib','pages','components','styles').decode().splitlines())
for p in git('diff','--name-only',base,'--','lib','pages','components','styles').decode().splitlines():
 if p not in basefiles:added[p]=hashlib.sha256(pathlib.Path(p).read_bytes()).hexdigest();continue
 before=git('show',base+':'+p).decode();after=pathlib.Path(p).read_text();a=before.splitlines(keepends=True);b=after.splitlines(keepends=True);chunks=[]
 for g in difflib.SequenceMatcher(None,a,b,autojunk=False).get_grouped_opcodes(6):chunks.append({'before':''.join(a[g[0][1]:g[-1][2]]),'after':''.join(b[g[0][3]:g[-1][4]])})
 if p=='pages/api/cron/c1-index.js' or any(not c['after'] or after.count(c['after'])!=1 for c in chunks):chunks=[{'before':before,'after':after}]
 restored=after
 for c in reversed(chunks):assert restored.count(c['after'])==1;restored=restored.replace(c['after'],c['before'])
 assert restored==before,p
 files[p]={'beforeHash':blob(before),'afterHash':blob(after),'chunks':chunks}
preserved={}
for p in git('ls-tree','-r','--name-only',base,'--','tools/fixtures').decode().splitlines():
 data=git('show',base+':'+p);assert pathlib.Path(p).read_bytes()==data,'Published fixture changed: '+p;preserved[p]=hashlib.sha256(data).hexdigest()
for p in ['lib/c1WeeklySourceReadiness.js']:added[p]=hashlib.sha256(pathlib.Path(p).read_bytes()).hexdigest()
pathlib.Path('tools/fixtures/c1-r6-account-recovery-source-seams-v2.json').write_text(json.dumps({'contract':'c1-r6-account-recovery-exact-inverse-v2','baselineCommit':base,'scope':'Pure source ranking reuse, exact archived capsule resume, safe source diagnostics, bounded broad-screen response transport and read-only FMP membership diagnostics. No financial replay or guard change.','files':files,'addedFiles':added,'preservedPublishedFixtures':preserved},indent=2)+'\n')
`;
 const r=spawnSync('python',['-c',script],{encoding:'utf8'});if(r.stderr)process.stderr.write(r.stderr);assert.equal(r.status,0);
}else{
 const f=require('./fixtures/c1-r6-account-recovery-source-seams-v2.json'),{restore,blob}=require('./c1-r6-account-recovery-seams.cjs');
 const {restoreAuthorizedOverlay}=require('./c1-account-policy-authorized-overlays.cjs');
 for(const [file,row]of Object.entries(f.files)){let raw=require('./c1-fmp-index-source-inverse.cjs').restore(file,restoreAuthorizedOverlay(file,fs.readFileSync(file,'utf8')));
 if(file==='pages/api/cron/c1-index.js'&&blob(raw)==='6a3ad9c239239e0f0a034a391501a277dae691c3'){
  const after="if ((result.status === 'advanced' || (result.status === 'already-current' && new Date().getUTCMinutes()<15)) && typeof collectC1FmpMembershipDiagnostic === 'function')";
  const before="if (result.status === 'advanced' && typeof collectC1FmpMembershipDiagnostic === 'function')";
  assert.equal(raw.split(after).length,2);raw=raw.replace(after,before);
 }
 const s=require('./c1-r6-first-source-seams.cjs').restore(file,raw);assert.equal(blob(s),row.afterHash);assert.equal(blob(restore(file,s)),row.beforeHash);assert.equal(restore(file,s+'\n// unknown'),s+'\n// unknown');}
 const restoreTemporaryQqq=require('./c1-r6-temporary-qqq-inverse.cjs').restore;
 const {createHash}=require('node:crypto');for(const [file,hash]of Object.entries(f.addedFiles))assert.equal(createHash('sha256').update(require('./c1-r6-first-source-seams.cjs').restore(file,fs.readFileSync(file,'utf8'))).digest('hex'),hash,file);
 for(const [file,hash]of Object.entries(f.preservedPublishedFixtures))assert.equal(createHash('sha256').update(restoreTemporaryQqq(file,fs.readFileSync(file))).digest('hex'),hash,file);
}
