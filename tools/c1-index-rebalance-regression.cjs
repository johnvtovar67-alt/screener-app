const assert=require('node:assert/strict');
const {createResearchModuleLoader}=require('./research-module-loader.cjs');
const loader=createResearchModuleLoader(process.cwd(),{'next/dist/compiled/node-html-parser':require('next/dist/compiled/node-html-parser'),'@vercel/blob':require('@vercel/blob')});
const {parseIndexNotice,parseWireIndexNotice,validateIndexNotice,reconcileIndexMembership,refreshIndexNotices,readIndexNotices,collectIndexNotices,readIndexNoticeHealth}=loader.load('lib/c1IndexReconciliation.js');
const seed=loader.load('data/c1-index-announcements.js').INDEX_NOTICE_SEED;
const n=seed[1], html='<table>'+n.changes.map(c=>'<tr><td>Dec 21, 2026</td><td>S&amp;P 500</td><td>'+({add:'Addition',remove:'Deletion'}[c.action])+'</td><td>Company</td><td>'+c.symbol+'</td><td>'+c.sector+'</td></tr>').join('')+'</table>';
assert.deepEqual(JSON.stringify(parseIndexNotice(html,n.url)),JSON.stringify(n));
const baseline={date:'2026-12-18',universeSymbols:['A','ARE','MOS'],signals:[{symbol:'A',sector:'Technology'},{symbol:'ARE',sector:'Real Estate'},{symbol:'MOS',sector:'Materials'}]};
const members=[{symbol:'A',sector:'Technology'},{symbol:'LNG',sector:'Energy'},{symbol:'ROIV',sector:'Healthcare'}];
const check=(m=members,notices=seed,date='2026-12-21')=>reconcileIndexMembership({baseline,members:m,notices,date});
assert.deepEqual([...check().removed],['ARE','MOS']);
assert.deepEqual([...check().actions].map(x=>x.type),['universe-removal','universe-removal']);
assert.throws(()=>check(members,[]),/authoritative/);
assert.throws(()=>check(members,seed,'2026-12-18'),/authoritative/);
assert.throws(()=>check(members.map(m=>m.symbol==='ROIV'?{...m,sector:'Energy'}:m)),/authoritative/);
assert.throws(()=>check([...members,members[0]]),/Duplicate/);
assert.throws(()=>check(members,[...seed,{...n,changes:[{symbol:'LNG',action:'remove',sector:'Energy'}]}]),/Conflicting/);
assert.throws(()=>validateIndexNotice({...n,announced:'2026-12-22'}));
assert.equal(check(baseline.universeSymbols.map(symbol=>({symbol,sector:baseline.signals.find(r=>r.symbol===symbol).sector})),seed,'2026-12-18').added.length,0);
const sectorNotice={index:'sp500',announced:'2026-12-18',effective:'2026-12-28',url:'https://press.spglobal.com/2026-12-18-Sector-Change',changes:[{symbol:'A',action:'sector',sector:'Energy'}]};
assert.deepEqual([...check(baseline.signals.map(r=>r.symbol==='A'?{...r,sector:'Energy'}:r),[sectorNotice],'2026-12-28').reclassified],['A']);
const records=new Map(),store={async read(k){return records.get(k)||null},async write(k,record,etag){if(records.has(k)&&!etag)throw Error('exists');records.set(k,{record,etag:'v'});}};
(async()=>{
 const now=new Date('2026-12-21T15:00:00Z'),path='test/';
 await refreshIndexNotices({now,store,path,collect:async()=>seed});
 const healthy=await readIndexNoticeHealth({now,store,path});
 assert.equal(healthy.status,'healthy');assert.equal(healthy.lastSuccessAt,now.toISOString());
 assert.equal((await readIndexNotices({now,store,path})).length,4);
 await refreshIndexNotices({now,store,path,collect:async()=>seed});
 await assert.rejects(refreshIndexNotices({now:new Date(+now+1000),store,path,collect:async()=>{throw Error('unavailable')}}));
 const degraded=await readIndexNoticeHealth({now:new Date(+now+1000),store,path});
 assert.equal(degraded.status,'degraded');assert.equal(degraded.failureCode,'PUBLIC_COLLECTION');
 assert.equal(degraded.lastSuccessAt,now.toISOString());
 await assert.rejects(readIndexNotices({now,store,path}),/health unavailable/);
 await assert.rejects(readIndexNotices({now:new Date(+now+1000),store,path}),/collection failed/);
 const later=new Date(+now+86400000);
 await refreshIndexNotices({now:later,store,path,collect:async()=>[sectorNotice]});
 const retained=await readIndexNotices({now:later,store,path});
 assert(retained.some(x=>x.url===n.url),'Old notices survive archive lookback');
 assert(retained.some(x=>x.url===sectorNotice.url),'Future changes retained before effective date');
 await assert.rejects(refreshIndexNotices({now:new Date(+later+1000),store,path,collect:async()=>[{...n,changes:[{symbol:'LNG',action:'remove',sector:'Energy'}]}]}),/Conflicting/);
 await assert.rejects(readIndexNotices({now:new Date(+later+5*86400000),store,path}),/stale/);
 // Provider lag cannot silently retain removed names after the effective date.
 assert.throws(()=>check(baseline.signals,seed,'2026-12-21'),/authoritative/);
 // A subsequent announced change is applied in effective-date order.
 const next={index:'sp500',announced:'2026-12-22',effective:'2026-12-24',url:'https://press.spglobal.com/2026-12-22-Index-Change',changes:[{symbol:'LNG',action:'remove',sector:'Energy'},{symbol:'XYZ',action:'add',sector:'Industrials'}]};
 const nextMembers=members.map(x=>x.symbol==='LNG'?{symbol:'XYZ',sector:'Industrials'}:x);
 assert.deepEqual([...check(nextMembers,[next,...seed],'2026-12-24').removed],['ARE','MOS']);
 assert.throws(()=>check(nextMembers,[next,...seed],'2026-12-23'),/authoritative/);
 await assert.rejects(collectIndexNotices({now,fetcher:async()=>new Response('denied',{status:403})}));
 // Same-origin redirects are permitted, but never forward requests off-site.
 const url=n.url,archive='https://press.spglobal.com/index.php?s=2429';
 const source='<table>'+n.changes.map(c=>'<tr><td>Dec 21, 2026</td><td>S&amp;P 500</td><td>'+({add:'Addition',remove:'Deletion'}[c.action])+'</td><td>Company</td><td>'+c.symbol+'</td><td>'+c.sector+'</td></tr>').join('')+'</table>';
 const archiveHtml='<a href="'+url+'">notice</a><a href="https://press.spglobal.com/2026-10-01-Old">old</a>';
 let calls=[];
 const fetcher=async target=>{calls.push(target);
  if(target.startsWith(archive))return new Response(archiveHtml);
  if(target===url)return new Response('',{status:302,headers:{location:url+'-canonical'}});
  if(target===url+'-canonical')return new Response(source);
  throw Error('Unexpected request');};
 const collected=await collectIndexNotices({now,fetcher});
 assert.equal(collected.length,1);assert.equal(collected[0].url,url);assert.equal(calls.length,3);
 await assert.rejects(collectIndexNotices({now,maxPages:1,fetcher:async target=>target.startsWith(archive)?
  new Response(archiveHtml):new Response('',{status:302,headers:{location:'https://example.com/'}})}));
 const wire='https://www.prnewswire.com/news-releases/test-sp-500-12345.html';
 const wireBase='https://www.prnewswire.com/news/s%26p-dow-jones-indices/';
 const wireHtml='<script type="application/ld+json">'+JSON.stringify({'@type':'NewsArticle',
  mainEntityOfPage:{'@id':wire},datePublished:'2026-12-04T22:59:00Z'})+'</script>'+
  '<h2 class="meta">News provided by</h2><a href="/news/s%26p-dow-jones-indices/"><strong>S&amp;P Dow Jones Indices</strong></a>'+
  '<div class="release-content"><table><tr><td>Effective Date</td><td>Index Name</td><td>Action</td><td>Company Name</td><td>Ticker</td><td>GICS Sector</td></tr>'+
  n.changes.map(c=>'<tr><td>Dec 21, 2026</td><td>S&amp;P 500</td><td>'+({add:'Addition',remove:'Deletion'}[c.action])+'</td><td>Company</td><td>'+c.symbol+'</td><td>'+c.sector+'</td></tr>').join('')+'</table></div>';
 const parsed=parseWireIndexNotice(wireHtml,wire);
 assert.deepEqual(JSON.parse(JSON.stringify(parsed.changes)),JSON.parse(JSON.stringify(n.changes)));
 assert.equal(parsed.announced,'2026-12-04');assert.equal(parsed.source,'prnewswire-spdji');
 assert.throws(()=>parseWireIndexNotice(wireHtml.replace('S&amp;P Dow Jones Indices','Another issuer'),wire),/identity/);
 assert.throws(()=>parseWireIndexNotice(wireHtml,wire.replace('12345','67890')),/identity/);
 const wirePage='<link rel="canonical" href="'+wireBase+'?page=1&amp;pagesize=25">'+
  '<a class="newsreleaseconsolidatelink" href="/news-releases/test-sp-500-12345.html"><h3><small>Dec 04, 2026, 17:59 ET</small> S&amp;P 500 Set to Join</h3></a>'+
  Array.from({length:23},(_,i)=>'<a class="newsreleaseconsolidatelink" href="/news-releases/other-'+(100+i)+'.html"><h3><small>Dec 03, 2026, 12:00 ET</small> Other news</h3></a>').join('')+
  '<a class="newsreleaseconsolidatelink" href="/news-releases/old-23456.html"><h3><small>Oct 01, 2026, 12:00 ET</small> Old news</h3></a>';
 const wireFetch=async target=>target.startsWith(archive)?new Response('',{status:403}):
  target===wire?new Response(wireHtml):new Response(wirePage);
 await assert.rejects(collectIndexNotices({now,fetcher:async target=>new Response('',{status:403})}),
  error=>error.indexSourceKind==='WIRE_ARCHIVE'&&error.indexSourceCode==='HTTP_403');
 await assert.rejects(collectIndexNotices({now,fetcher:async target=>target.startsWith(archive)?
  new Response('',{status:403}):target===wire?new Response('',{status:403}):new Response(wirePage)}),
  error=>error.indexSourceKind==='WIRE_RELEASE');
 await assert.rejects(refreshIndexNotices({now:new Date(+now+5000),store,path:'attribution/',
  collect:async()=>collectIndexNotices({now,fetcher:async()=>new Response('',{status:403})})}));
 assert.equal((await readIndexNoticeHealth({now:new Date(+now+5000),store,path:'attribution/'})).failureSource,'WIRE_ARCHIVE');
 const wireNotices=await collectIndexNotices({now,fetcher:wireFetch});
 assert.equal(wireNotices.length,1);assert.equal(wireNotices[0].url,wire);
 await assert.rejects(collectIndexNotices({now,maxPages:1,fetcher:async target=>target.startsWith(archive)?
  new Response('',{status:403}):new Response(wirePage.replace('Oct 01, 2026','Dec 01, 2026'))}),/coverage/);
 const stale=await readIndexNoticeHealth({now:new Date(+later+5*86400000),store,path});
 assert.equal(stale.status,'stale');
 console.log('PASS: index notice parsing, multi-security changes, conflicting data, sector changes, timing, repeat refresh and source failure.');
})().catch(e=>{console.error(e);process.exitCode=1});
