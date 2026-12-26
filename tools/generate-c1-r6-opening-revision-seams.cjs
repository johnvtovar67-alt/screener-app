const fs=require('node:fs'),assert=require('node:assert/strict'),{spawnSync}=require('node:child_process');
if(process.argv.includes('--write')){
 const script=String.raw`
import difflib,hashlib,json,pathlib,subprocess
base='dd01476597d8f419bc32d2fa9e40409620669977'
def git(*args):return subprocess.run(['git',*args],check=True,stdout=subprocess.PIPE).stdout
def blob(s):
 b=s.encode();return hashlib.sha1(('blob '+str(len(b))+'\0').encode()+b).hexdigest()
files={}
paths=git('diff','--name-only',base,'--','lib','pages','components','styles').decode().splitlines()
assert sorted(paths)==['lib/c1R6AccountProjection.js']
for p in paths:
 before=git('show',base+':'+p).decode();after=pathlib.Path(p).read_text();a=before.splitlines(keepends=True);b=after.splitlines(keepends=True);chunks=[]
 for g in difflib.SequenceMatcher(None,a,b,autojunk=False).get_grouped_opcodes(6):chunks.append({'before':''.join(a[g[0][1]:g[-1][2]]),'after':''.join(b[g[0][3]:g[-1][4]])})
 if any(not c['after'] or after.count(c['after'])!=1 for c in chunks):chunks=[{'before':before,'after':after}]
 restored=after
 for c in reversed(chunks):assert restored.count(c['after'])==1;restored=restored.replace(c['after'],c['before'])
 assert restored==before,p
 files[p]={'beforeHash':blob(before),'afterHash':blob(after),'chunks':chunks}
preserved={}
for p in git('ls-tree','-r','--name-only',base,'--','tools/fixtures').decode().splitlines():
 data=git('show',base+':'+p);assert pathlib.Path(p).read_bytes()==data,'Published fixture changed: '+p;preserved[p]=hashlib.sha256(data).hexdigest()
pathlib.Path('tools/fixtures/c1-r6-opening-revision-seams-v1.json').write_text(json.dumps({'contract':'c1-r6-opening-revision-exact-inverse-v1','baselineCommit':base,'scope':'Finalize first unissued D projection once under its actual fixed all-sleeve authority before strict original/revised price comparison; no changed protected review or financial/source/phase/risk waiver.','files':files,'preservedPublishedFixtures':preserved},indent=2)+'\n')
`;
 const r=spawnSync('python',['-c',script],{encoding:'utf8'});if(r.stderr)process.stderr.write(r.stderr);assert.equal(r.status,0);
}else{
 const f=require('./fixtures/c1-r6-opening-revision-seams-v1.json'),{restore,blob}=require('./c1-r6-opening-revision-seams.cjs');
 const {restoreAuthorizedOverlay}=require('./c1-account-policy-authorized-overlays.cjs');
 for(const [file,row]of Object.entries(f.files)){const s=require('./c1-saved-weekly-sale-inverse.cjs').restore(file,require('./c1-fmp-index-source-inverse.cjs').restore(file,restoreAuthorizedOverlay(file,fs.readFileSync(file,'utf8'))));assert.equal(blob(s),row.afterHash,file);assert.equal(blob(restore(file,s)),row.beforeHash,file);assert.equal(restore(file,s+'\n// unknown'),s+'\n// unknown');}
 const restoreTemporaryQqq=require('./c1-r6-temporary-qqq-inverse.cjs').restore,{createHash}=require('node:crypto');for(const [file,hash]of Object.entries(f.preservedPublishedFixtures))assert.equal(createHash('sha256').update(restoreTemporaryQqq(file,fs.readFileSync(file))).digest('hex'),hash,file);
 console.log('PASS: completeDD source inverse, strict unknown rejection and all'+Object.keys(f.preservedPublishedFixtures).length+' published fixtures unchanged.');
}
