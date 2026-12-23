// Maintainer-only snapshot; build/check never rewrites a fixture or expectation.
const fs=require('node:fs'),assert=require('node:assert/strict'),{spawnSync}=require('node:child_process');
if(process.argv.includes('--write')){
 const script=String.raw`
import difflib,hashlib,json,pathlib,subprocess
base='41a8a08c85081f91319bd4b8140f404b4e59352f'
def git(*args):return subprocess.run(['git',*args],check=True,stdout=subprocess.PIPE).stdout
def blob(s):
 b=s.encode();return hashlib.sha1(('blob '+str(len(b))+'\0').encode()+b).hexdigest()
files={}
for path in git('diff','--name-only',base,'--','lib','components','pages','styles').decode().splitlines():
 before=git('show',base+':'+path).decode();after=pathlib.Path(path).read_text()
 if before==after:continue
 a=before.splitlines(keepends=True);b=after.splitlines(keepends=True);chunks=[]
 for g in difflib.SequenceMatcher(None,a,b,autojunk=False).get_grouped_opcodes(6):
  chunks.append({'before':''.join(a[g[0][1]:g[-1][2]]),'after':''.join(b[g[0][3]:g[-1][4]])})
 if any(not c['after'] or after.count(c['after'])!=1 for c in chunks):chunks=[{'before':before,'after':after}]
 restored=after
 for c in reversed(chunks):
  assert restored.count(c['after'])==1,path
  restored=restored.replace(c['after'],c['before'])
 assert restored==before,path
 files[path]={'beforeHash':blob(before),'afterHash':blob(after),'chunks':chunks}
prior=json.loads(pathlib.Path('tools/fixtures/c1-financial-history-replay-source-seams.json').read_text())['preservedFixtures']
meta={'contract':'c1-r6-live-source-inverse-v1','baselineCommit':base,'authority':'Owner Update the screener; R6 protocol69cc/acceptance1b62; prospective live adapters only','files':files,'preservedFixtures':prior}
pathlib.Path('tools/fixtures/c1-r6-live-source-seams.json').write_text(json.dumps(meta,indent=2)+'\n')
proof=json.loads(pathlib.Path('tools/fixtures/c1-r6-native-source-v1.json').read_text())
names={'c1RecentMomentumChallengerSimulator':'c1R6NativeSimulator','c1ActualFillReplay':'c1R6ActualFillReplay','c1AccountLedger':'c1R6AccountLedger','c1PaperEvents':'c1R6PaperEvents','c1AccountProjection':'c1R6AccountProjection','c1AccountPurchaseEligibility':'c1R6AccountPurchaseEligibility','c1AdditionalSwingCapacity':'c1R6AdditionalSwingCapacity','c1StockClassification':'c1R6StockClassification','c1StockMomentumExit':'c1R6StockMomentumExit'}
rows={}
for source,pin in proof['files'].items():
 old=(pathlib.Path('tools/fixtures/c1-r6-native-accepted')/pathlib.Path(source).name).read_text();target='lib/'+names[pathlib.Path(source).stem]+'.js';new=pathlib.Path(target).read_text()
 assert hashlib.sha256(old.encode()).hexdigest()==pin['acceptedWeeklySHA256']
 a=old.splitlines(keepends=True);b=new.splitlines(keepends=True);chunks=[]
 for g in difflib.SequenceMatcher(None,a,b,autojunk=False).get_grouped_opcodes(6):chunks.append({'before':''.join(a[g[0][1]:g[-1][2]]),'after':''.join(b[g[0][3]:g[-1][4]])})
 if any(not c['after'] or new.count(c['after'])!=1 for c in chunks):chunks=[{'before':old,'after':new}]
 restored=new
 for c in reversed(chunks):
  assert restored.count(c['after'])==1,target
  restored=restored.replace(c['after'],c['before'])
 assert restored==old,target
 rows[target]={'acceptedSource':source,'acceptedSHA256':pin['acceptedWeeklySHA256'],'liveSHA256':hashlib.sha256(new.encode()).hexdigest(),'completeInverse':chunks}
pathlib.Path('tools/fixtures/c1-r6-native-live-transports-v1.json').write_text(json.dumps({'contract':'accepted-r6-native-to-live-transports-v1','files':rows},indent=2)+'\n')
`;
 const result=spawnSync('python',['-c',script],{encoding:'utf8'});if(result.stdout)process.stdout.write(result.stdout);if(result.stderr)process.stderr.write(result.stderr);assert.equal(result.status,0);
}else{
 const inverse=require('./c1-r6-live-seams.cjs'),f=require('./fixtures/c1-r6-live-source-seams.json');
 for(const [file,p]of Object.entries(f.files)){const source=require('./c1-r6-refresh-recovery-seams.cjs').restore(file,require('./c1-fmp-index-source-inverse.cjs').restore(file,fs.readFileSync(file,'utf8')));assert.equal(inverse.blob(source),p.afterHash,file);assert.equal(inverse.blob(inverse.restore(file,source)),p.beforeHash,file);}
}
