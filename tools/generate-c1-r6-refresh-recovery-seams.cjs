const fs=require('node:fs'),assert=require('node:assert/strict'),{spawnSync}=require('node:child_process');
if(process.argv.includes('--write')){
 const script=String.raw`
import difflib,hashlib,json,pathlib,subprocess
base='c76d9ed1a7b10a547cc0bda0d2237abb8b48e486'
def git(*args):return subprocess.run(['git',*args],check=True,stdout=subprocess.PIPE).stdout
def blob(s):
 b=s.encode();return hashlib.sha1(('blob '+str(len(b))+'\0').encode()+b).hexdigest()
files={}
for p in git('diff','--name-only',base,'--','lib','pages','components','styles').decode().splitlines():
 before=git('show',base+':'+p).decode();after=pathlib.Path(p).read_text();chunks=[]
 for g in difflib.SequenceMatcher(None,before.splitlines(keepends=True),after.splitlines(keepends=True),autojunk=False).get_grouped_opcodes(6):
  a=before.splitlines(keepends=True);b=after.splitlines(keepends=True);chunks.append({'before':''.join(a[g[0][1]:g[-1][2]]),'after':''.join(b[g[0][3]:g[-1][4]])})
 if any(not c['after'] or after.count(c['after'])!=1 for c in chunks):chunks=[{'before':before,'after':after}]
 restored=after
 for c in reversed(chunks):
  assert restored.count(c['after'])==1,p
  restored=restored.replace(c['after'],c['before'])
 assert restored==before,p
 files[p]={'beforeHash':blob(before),'afterHash':blob(after),'chunks':chunks}
preserved={}
for p in git('ls-tree','-r','--name-only',base,'--','tools/fixtures').decode().splitlines():
 data=git('show',base+':'+p);assert pathlib.Path(p).read_bytes()==data,'Published fixture changed: '+p
 preserved[p]=hashlib.sha256(data).hexdigest()
pathlib.Path('tools/fixtures/c1-r6-refresh-recovery-source-seams-v1.json').write_text(json.dumps({'contract':'c1-r6-refresh-recovery-exact-source-inverse-v1','baselineCommit':base,'scope':'Observed normal Reload transport/duplicate pure-work repair only; every old source/economic oracle and published fixture retained.','files':files,'preservedPublishedFixtures':preserved},indent=2)+'\n')
`;
 const result=spawnSync('python',['-c',script],{encoding:'utf8'});if(result.stderr)process.stderr.write(result.stderr);assert.equal(result.status,0);
}else{
 const f=require('./fixtures/c1-r6-refresh-recovery-source-seams-v1.json'),{restore,blob}=require('./c1-r6-refresh-recovery-seams.cjs');
 for(const [file,row]of Object.entries(f.files)){const text=require('./c1-r6-account-recovery-seams.cjs').restore(file,require('./c1-fmp-index-source-inverse.cjs').restore(file,fs.readFileSync(file,'utf8')));assert.equal(blob(text),row.afterHash);assert.equal(blob(restore(file,text)),row.beforeHash);}
}
