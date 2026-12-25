import {useEffect, useMemo, useState} from 'react';

const date = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : 'Unknown';
const ticker = v => typeof v === 'string' && /^[A-Z][A-Z0-9.-]{0,14}$/.test(v) ? v : 'Unknown';
const fmt = (v, suffix = '%', signed = true) => Number.isFinite(v)
  ? (signed && v > 0 ? '+' : '') + v.toFixed(2) + suffix : '—';
const label = (v, allowed) => allowed.includes(v) ? v.replaceAll('-', ' ') : 'unknown';
const kind = v => label(v, ['target','blocked','conditional','buy','sell','fill']);
const role = v => label(v, ['ordinary','reserve']);
const state = v => label(v, ['issued','projected','selected','blocked','cancelled','recorded','superseded','no-longer-listed']);
const status = v => label(v, ['measured','missing-bars','unverified','pending']);
const action = v => label(v, ['enter','exit','already-open','no-paper-position','same-close-exit','no-capacity','duplicate-proposal','observation-only']);
const arrays = ['observedSessions','missingSessions','unobservedSessions','recovered','events','rows','gaps','issues','problems'];

function SignalReturns({row}) {
  if (row?.status !== 'measured') return null;
  return <>
    <p>{date(row.from)} to {date(row.through)} · {fmt(row.returnPct)}</p>
    <p>SPY {fmt(row.spyPct)} · Excess {fmt(row.excessSpyPct,' pp')}</p>
    <p>QQQ {fmt(row.qqqPct)} · Excess {fmt(row.excessQqqPct,' pp')}</p>
  </>;
}

// Compare only records already available to this signed-in browser. A repeated
// instruction, another allocation or a change in size is one symbol/day.
// The report does not establish event order within a historical session.
function BuyFillReview({report}){
  const cutoff=date(report.asOf);
  if(cutoff==='Unknown'||report.problems.includes('CONFLICTING_RECORD'))
    return <p>Buy comparison unavailable. The report date or records could not be verified.</p>;
  const issued=new Map(),bought=new Set(),saleDates=new Set();
  for(const row of [...report.recovered,...report.events]){
    const day=date(row?.date),symbol=ticker(row?.symbol);
    if(day==='Unknown'||day<'2026-12-01'||day>cutoff||symbol==='Unknown')continue;
    const key=day+'/'+symbol;
    if(row.kind==='buy'&&row.status==='issued'&&row.side==='buy'&&Number.isSafeInteger(row.shares)&&row.shares>0)
      issued.set(key,{day,symbol,key});
    if(row.kind!=='fill'||row.status!=='recorded'||!Number.isSafeInteger(row.shares)||row.shares<=0)continue;
    if(row.side==='buy')bought.add(key);
    if(row.side==='sell')saleDates.add(day);
  }
  const all=[...issued.values()].sort((a,b)=>b.day.localeCompare(a.day)||a.symbol.localeCompare(b.symbol));
  const unmatched=all.filter(row=>!bought.has(row.key));
  const saleDays=all.filter(row=>saleDates.has(row.day));
  return <section aria-label="Issued buys and recorded fills">
    <h4>Buy recommendations and recorded fills</h4>
    {all.length?<><p>Distinct buy recommendations · {all.length} (December 1, 2026 through {cutoff})</p>
      <p>With a same-day purchase · {all.length-unmatched.length}<br/>Without a recorded purchase · {unmatched.length}</p>
      <p>On days with a recorded sale or trim · {saleDays.length} issued, {unmatched.filter(row=>saleDates.has(row.day)).length} without a recorded purchase</p>
      <details><summary>Check dates and symbols</summary>
        {all.map(row=><p key={row.key}>{row.day} · {row.symbol} · {bought.has(row.key)?'Purchase recorded':'No purchase recorded'}{saleDates.has(row.day)?' · Sale or trim that day':''}</p>)}
      </details></>:<p>No issued buys found in the available records. Missing reviews cannot be counted.</p>}
    <p>Each stock counts once per day across allocations and repeated reviews. A partial purchase counts as a purchase. A same-day sale may have occurred before or after it.</p>
    <p>These saved records can be incomplete. A missing fill does not prove a missed trade. A failed review cannot tell us what would have been offered.</p>
  </section>;
}

function BenchmarkSummary({report}) {
  const {portfolio:p, observedSessions, missingSessions, unobservedSessions, gaps, issues, problems, recovered} = report;
  const signals = report.rows.filter(r => r?.kind !== 'fill');
  const compared = signals.filter(r => r?.status === 'measured').length;
  const detail = missingSessions.length + unobservedSessions.length + gaps.length;
  const historicalGaps = Array.isArray(report.historicalGaps) ? report.historicalGaps : [];
  const upcoming = date(report.trackingSince) !== 'Unknown' && report.trackingSince > report.asOf;
  const updated = typeof report.updatedAt === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d/.test(report.updatedAt)
    ? new Date(report.updatedAt).toLocaleString('en-US', {timeZone:'America/Chicago', dateStyle:'medium', timeStyle:'short'}) + ' CT' : 'Unknown';
  return <>
    <p>{upcoming ? 'First tracking close expected ' + date(report.trackingSince) + ' · Latest completed close ' + date(report.asOf)
      : 'Tracking from ' + date(report.trackingSince) + ' through ' + date(report.asOf)} · Updated {updated}</p>
    {report.pending && <p className="warning">New observations are awaiting comparison. These results cover the last completed report.</p>}
    <BuyFillReview report={report}/>
    <p><strong>{compared} of {signals.length} signals measured</strong> · {report.rows.length - signals.length} recorded fills kept separate</p>
    <p>{observedSessions.length} sessions observed · {missingSessions.length} missing · {unobservedSessions.length} unobserved · {gaps.length} missing prices</p>
    {((!upcoming && !observedSessions.length) || detail > 0 || issues.length + problems.length > 0) &&
      <p className="warning">Coverage is incomplete. An unobserved session is unknown, even if the report lists no recommendations.{issues.length + problems.length > 0 && ' Some source or calculation checks remain unresolved.'}</p>}
    {detail > 0 && <details><summary>Coverage gaps</summary>
      {!!missingSessions.length && <p>Missing sessions · {missingSessions.map(date).join(', ')}</p>}
      {!!unobservedSessions.length && <p>Unobserved sessions · {unobservedSessions.map(date).join(', ')}</p>}
      {!!gaps.length && <p>Missing prices · {gaps.map(g => ticker(g?.symbol) + ' ' + date(g?.date)).join(', ')}</p>}
    </details>}
    {upcoming ? <p>Forward results are pending the first eligible close.</p> : p ? <>
      <h4>Hypothetical portfolio · {date(p.from)} to {date(p.through)}</h4>
      <div className="returns">
        {[['Model',p.returnPct,p.drawdownPct],['SPY',p.spyPct,p.spyDrawdownPct],['QQQ',p.qqqPct,p.qqqDrawdownPct]].map(([name,value,dd]) =>
          <div key={name}>{name}<strong>{fmt(value)}</strong><small>Max drawdown {fmt(dd)}</small></div>)}
      </div>
      <p>Model excess · SPY {fmt(p.excessSpyPct,' pp')} · QQQ {fmt(p.excessQqqPct,' pp')}</p>
      <p>Cash {fmt(p.cashPct,'%',false)} · {Array.isArray(p.open) ? p.open.length : '—'} open · {Number.isInteger(p.completed) ? p.completed : '—'} closed</p>
      <p>Win rate {fmt(p.winRatePct,'%',false)} · Mean closed return {fmt(p.expectancyPct)} · Profit factor {fmt(p.profitFactor,'',false)}</p>
    </> : <p>Model return unavailable. A comparison needs eligible issued signals and complete prices.</p>}
    <p>Only captured instructions enter the model. A missed review can change its results. This model is separate from the three original shadow experiments and your actual investments. The model assumes 0.12% per side and simplified sizing. A dash means evidence is unavailable.</p>
    {!!signals.length && <details><summary>Signal comparisons ({signals.length})</summary>
      <p>Gross returns use the same dates for each security and both benchmarks. A sell tracks the stock after the signal.</p>
      {signals.slice().reverse().map((r,i) => <article key={i}>
        <strong>{ticker(r?.symbol)} · {kind(r?.kind)} · {state(r?.signalStatus)}</strong>
        <p>{date(r?.date)} · {role(r?.role)} selection · {status(r?.status)} · Model {action(r?.modelAction)}</p>
        <SignalReturns row={r}/>
      </article>)}
    </details>}
    <details><summary>Recovered records ({recovered.length})</summary>
      <p>Retrospective comparisons start at the recorded session close. They cannot establish what was observed in real time and are excluded from forward results.</p>
      {!!historicalGaps.length && <p className="warning">Historical missing prices ({historicalGaps.length}) · {historicalGaps.map(g => ticker(g?.symbol) + ' ' + date(g?.date)).join(', ')}</p>}
      {recovered.slice().reverse().map((r,i) => <article key={i}>
        <strong>{date(r?.date)} · {ticker(r?.symbol)} · {kind(r?.kind)} · {state(r?.status)}</strong>
        {r?.retrospective?.status === 'measured' ? <SignalReturns row={r.retrospective}/> :
          <p>{r?.kind === 'fill' ? 'Recorded fill only' : 'Retrospective comparison unavailable'}</p>}
      </article>)}
    </details>
    <details><summary>How the comparison works</summary>
      <p>Dividend-adjusted closes start at the first regular close after observation, no earlier than the scheduled date. An issued buy runs to the next issued exit or the latest close. Other signals run to the latest close. Excess is measured in percentage points (pp).</p>
      <p>Only issued instructions drive the paper model. It starts in cash earning zero. Each new name uses up to one sixth of portfolio value, limited by cash and six names. A sale other than a reduction closes the whole name across allocations. Sales precede purchases. Adds, reductions and same-close re-entry are excluded.</p>
      <p>Blocked and conditional signals are observations. Neither a signal nor a hypothetical return establishes an actual fill or a brokerage result.</p>
    </details>
    <style jsx>{`
      p{margin:6px 0;color:#475569}h4{margin:14px 0 8px}.warning{color:#854d0e}
      .returns{display:grid;gap:8px;grid-template-columns:repeat(auto-fit,minmax(min(140px,100%),1fr))}
      .returns div{min-width:0;padding:10px;background:#f1f6fb;border-radius:8px}
      .returns strong{display:block;font-size:1.25em;margin:5px 0;font-variant-numeric:tabular-nums}
      details{margin-top:10px}summary{cursor:pointer;font-weight:700}article{margin-top:9px;border-top:1px solid #dbe3ee;padding-top:9px}
    `}</style>
  </>;
}

export default function R6ForwardReport({accountKey, refresh}) {
  // A new identity hides the prior account's report before the effect runs.
  const request = useMemo(() => ({}), [accountKey, refresh]);
  const [result, setResult] = useState(null);
  useEffect(() => {
    if (!accountKey) return;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    let current = true;
    async function read() {
      try {
        const response = await fetch('/api/r6-forward', {
          method:'GET', cache:'no-store', redirect:'error', signal:controller.signal,
          headers:{authorization:'Bearer ' + accountKey},
        });
        if (response.status === 404) {
          if (current) setResult({request, waiting:true});
          return;
        }
        if (!response.ok) throw new Error();
        const report = await response.json();
        if (report?.contract !== 'r6-forward-report-v1' || !arrays.every(k => Array.isArray(report[k]))) throw new Error();
        if (current) setResult({request, report});
      } catch {
        if (current) setResult({request, error:true});
      } finally {
        clearTimeout(timer);
      }
    }
    void read();
    return () => { current = false; clearTimeout(timer); controller.abort(); };
  }, [request, accountKey]);
  if (!accountKey) return null;
  return <section aria-label="R6 forward tracking" className="forward">
    <h3>R6 signals vs. SPY and QQQ</h3>
    {result?.request !== request ? <p role="status">Loading benchmark report…</p>
      : result.waiting ? <p role="status">Awaiting the first benchmark report. Coverage is unknown.</p>
      : result.error ? <p role="status">Benchmark report unavailable. Coverage is unknown.</p>
      : <BenchmarkSummary report={result.report}/>}
    <style jsx>{`
      .forward{min-width:0;overflow-wrap:anywhere;line-height:1.45;border:1px solid #dbe3ee;border-radius:12px;padding:12px}
      h3{margin:0 0 8px}p{margin:0;color:#475569}
    `}</style>
  </section>;
}
