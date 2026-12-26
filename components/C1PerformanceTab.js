import {Fragment, useCallback, useEffect, useState} from 'react';
import reference from '../data/r6-performance-reference.json';
import R6ForwardReport from './R6ForwardReport';

const CURRENT_METHOD = 'R6 GT10 with approved Q5';
const money = value => Number.isFinite(value) ? value.toLocaleString('en-US', {style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 2}) : '—';
const percent = value => Number.isFinite(value) ? `${value >= 0 ? '+' : ''}${value.toFixed(2)}%` : '—';
const integer = value => Number.isFinite(value) ? value.toLocaleString('en-US') : '—';
const date = value => typeof value === 'string' ? value.slice(0, 10) : '—';
const summaryValue = (summary, key, format = integer) => summary ? format(summary[key]) : '—';
const ratio = value => Number.isFinite(value) ? value.toFixed(2) : '—';
const scorecardMetrics = [
  ['Completed investments', 'completed', integer], ['Open investments', 'openInvestments', integer],
  ['Profitable', 'wins', integer], ['Losing', 'losses', integer],
  ['Breakeven', 'breakeven', integer], ['Win rate', 'winRatePct', percent], ['Average investment return', 'averageReturnPct', percent],
  ['Median net return', 'medianReturnPct', percent], ['Average winning return', 'averageWinReturnPct', percent],
  ['Median winning return', 'medianWinReturnPct', percent], ['Average losing return', 'averageLossReturnPct', percent],
  ['Median losing return', 'medianLossReturnPct', percent], ['Average winner-to-loser return ratio', 'winnerToLoserRatio', ratio],
  ['Profit factor', 'profitFactor', ratio], ['Net expectancy per investment', 'netExpectancyPerInvestment', money],
  ['Realized net P&L', 'totalNetRealizedPnl', money],
];
const comparisonMetrics = scorecardMetrics.filter(([, key]) => key !== 'openInvestments');
const benchmarks = {
  'R6 GT10': reference.strategies.GT10,
  'R6 GT10 with approved Q5': reference.strategies['Approved Q5'],
};
const comparisonValue = (result, key, format, benchmark = false) => {
  if (!result) return '—';
  if (result.completed === 0 && key !== 'completed') return 'No completed investments';
  if (key === 'winnerToLoserRatio' && result.winnerToLoserRatio === undefined)
    return Number.isFinite(result.averageWinReturnPct) && Number.isFinite(result.averageLossReturnPct) && result.averageLossReturnPct < 0
      ? ratio(result.averageWinReturnPct / Math.abs(result.averageLossReturnPct)) : '—';
  if (key === 'profitFactor' && result.losses === 0 && result.completed > 0)
    return 'Not defined — no losing investments';
  if (key === 'winnerToLoserRatio' && result.completed > 0 && (!result.wins || !result.losses))
    return 'Unavailable — needs winners and losers';
  if (benchmark && key === 'netExpectancyPerInvestment') return 'Different dollar capital base';
  if (benchmark && key === 'totalNetRealizedPnl') return 'Different dollar capital base';
  return summaryValue(result, key, format);
};

function Scorecard({label, result, benchmark = false}) {
  const completed = Number.isFinite(result?.completed) ? result.completed : 0;
  return <article className="scorecard" data-scorecard={label}>
    <h4>{label}</h4>
    {completed === 0
      ? <><p>{integer(result?.openInvestments || 0)} open investments. Open positions are excluded from completed statistics.</p><b>No completed investments under this methodology yet.</b></>
      : <dl className="scorecardMetrics">{scorecardMetrics.map(([metric, key, format]) => <Fragment key={key}>
        <dt>{metric}</dt><dd>{key === 'profitFactor' && !Number.isFinite(result?.[key]) && result.wins > 0 && result.losses === 0
          ? 'Not defined — no losing investments'
          : key === 'winnerToLoserRatio' && !Number.isFinite(result?.[key]) && (!result.wins || !result.losses)
            ? 'Unavailable — needs winners and losers'
            : summaryValue(result, key, format)}</dd>
      </Fragment>)}</dl>}
    {benchmark && <small>{benchmark}</small>}
  </article>;
}

export default function C1PerformanceTab({accountKey = ''}) {
  const [state, setState] = useState({status: 'idle', data: null, message: ''});
  const [selectedMethod, setSelectedMethod] = useState(CURRENT_METHOD);
  const [forwardRefresh, setForwardRefresh] = useState(0);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const load = useCallback(async () => {
    if (!accountKey) {
      setState({status: 'needs-account', data: null, message: ''});
      return;
    }
    setState(current => ({...current, status: 'loading', message: ''}));
    try {
      const response = await fetch('/api/c1-performance', {
        method: 'GET',
        headers: {authorization: `Bearer ${accountKey}`},
        cache: 'no-store',
      });
      let payload;
      try { payload = await response.json(); } catch { payload = null; }
      if (!response.ok || payload?.contract !== 'c1-read-only-performance-v1') {
        throw new Error(payload?.error || 'Saved investment history is unavailable.');
      }
      setState({status: 'ready', data: payload, message: ''});
    } catch {
      setState({status: 'error', data: null, message: 'Performance data could not be loaded. Your trading screens and saved records are unaffected. Try this tab again later.'});
    }
  }, [accountKey]);

  useEffect(() => { void load(); }, [load]);
  const data = state.data;
  const completedRows = (data?.completedInvestments || []).filter(row=>row.role!=='Core');
  const openRows = (data?.openInvestmentDetails || []).filter(row=>row.role!=='Core');
  const temporaryQqq = data?.temporaryQqq?.status==='unavailable' ? null : data?.temporaryQqq;
  const temporaryQqqOpen = temporaryQqq?.openPosition || null;
  const temporaryQqqOpenVerified = !temporaryQqqOpen || temporaryQqqOpen.markStatus==='verified-provider-mark'&&Number.isFinite(temporaryQqqOpen.unrealizedDollarPnl);
  const tradeRows = [
    ...completedRows.map(row => ({...row, status:'Closed', sortDate:row.exitDate, displayPrice:row.averageExitPrice})),
    ...openRows.map(row => ({...row, status:'Open', sortDate:data?.asOfSession||row.entryDate,
      displayPrice:row.markStatus==='verified-provider-mark'?row.quote?.price:null,
      returnPct:row.unrealizedReturnPct, realizedDollarPnl:row.unrealizedDollarPnl, shares:row.shares,
      averageEntryPrice:row.shares>0&&Number.isFinite(row.acquisitionCost)?row.acquisitionCost/row.shares:null,
      exitDate:null, transactions:row.transactions||[]})),
    ...(temporaryQqq?.closedEpisodes||[]).map(row=>({...row,status:'Closed',sortDate:row.exitDate,displayPrice:row.averageExitPrice})),
    ...(temporaryQqqOpen?[{...temporaryQqqOpen,status:'Open',sortDate:data?.asOfSession||temporaryQqqOpen.entryDate,
      displayPrice:temporaryQqqOpen.markStatus==='verified-provider-mark'?temporaryQqqOpen.quote?.price:null,
      returnPct:temporaryQqqOpen.returnPct,realizedDollarPnl:temporaryQqqOpen.realizedDollarPnl,exitDate:null}]:[]),
  ].sort((a,b)=>String(b.sortDate||'').localeCompare(String(a.sortDate||''))||a.symbol.localeCompare(b.symbol));
  const verifiedUnrealized = openRows.filter(row=>row.markStatus==='verified-provider-mark'&&Number.isFinite(row.unrealizedDollarPnl));
  const verifiedAllOpen = verifiedUnrealized.length===openRows.length&&temporaryQqqOpenVerified;
  const verifiedOpenPnl = verifiedUnrealized.reduce((sum,row)=>sum+row.unrealizedDollarPnl,0)+(temporaryQqqOpen?temporaryQqqOpen.unrealizedDollarPnl||0:0);
  const dividendsVerified = Number.isFinite(data?.reconciliation?.recordedDividends)&&data?.reconciliation?.dividendEvidenceStatus==='approved-statement-journal-evidence';
  const subtotal = Number.isFinite(data?.summary?.totalNetRealizedPnl)&&verifiedAllOpen&&Number.isFinite(temporaryQqq?.realizedNet)
    ? data.summary.totalNetRealizedPnl+temporaryQqq.realizedNet+verifiedOpenPnl+(dividendsVerified?data.reconciliation.recordedDividends:0):null;
  const periodDates = [...completedRows.map(row=>row.entryDate),...openRows.map(row=>row.entryDate),...(temporaryQqq?.closedEpisodes||[]).map(row=>row.entryDate),...(temporaryQqqOpen?[temporaryQqqOpen.entryDate]:[])].filter(value=>typeof value==='string').sort();
  const comparisonActual = data?.methodologyScorecards?.[selectedMethod];
  const comparisonBacktest = benchmarks[selectedMethod] || null;
  const methodologyScorecards = data?.methodologyScorecards || {};
  const allMethods = Object.entries(methodologyScorecards);
  const methodTypes = data?.entryTypeScorecardsByMethod || {};
  const currentEntryTypes = data?.currentMethodEntryTypeScorecards || {};

  return <section className="card performance" aria-label="R6 investment performance" data-read-only="true">
    <div className="performanceHead">
      <div><h2>Performance</h2><p className="sub">Read-only reporting from the existing saved investment record. Historical episodes retain their original methodology attribution.</p></div>
      <button type="button" onClick={() => { setForwardRefresh(n => n + 1); void load(); }} disabled={state.status === 'loading'}>{state.status === 'loading' ? 'Loading…' : 'Refresh performance'}</button>
    </div>
    <p className="readOnlyNotice">This view reads saved investments and benchmark reports. It does not place trades, record fills, change account data, or connect to a brokerage.</p>
    {!accountKey && <div className="card" role="status"><b>Connect your existing saved portfolio to view recorded investments.</b><p className="sub">The tab uses the sync key already saved in this browser. It does not connect to a brokerage.</p></div>}
    {state.status === 'loading' && <p role="status">Loading saved investment history…</p>}
    {state.status === 'error' && <div className="card" role="status"><b>Performance data unavailable</b><p>{state.message}</p></div>}
    {state.status === 'ready' && <>
      <p className="sub">Owner-recorded account history through {data.asOfSession}. Entries and fills are not brokerage-reconciled.</p>

      <section className="performanceOverall" aria-labelledby="performance-overall-heading">
        <h3 id="performance-overall-heading">Overall</h3>
        <p className="performancePeriod">{periodDates.length ? `${date(periodDates[0])} through ${date(data.asOfSession)}` : `As of ${date(data.asOfSession)}`}</p>
        <div className="performanceValue">{subtotal === null ? <><b>Verified P&amp;L subtotal unavailable</b><span>One or more open positions lack a current verified mark, temporary QQQ history is unavailable, or completed realized P&amp;L is incomplete.</span></> : <><b className={subtotal >= 0 ? 'positive' : 'negative'}>{money(subtotal)}</b><span>Verified R6 stock + temporary QQQ realized and marked unrealized P&amp;L{dividendsVerified ? ' + approved recorded dividends' : ''}</span></>}</div>
        <p className="benchmarkLine">SPY — unavailable · QQQ — unavailable · Same-period account benchmark returns require a verified daily account equity curve and external-cash-flow series.</p>
        {data.temporaryQqq?.status==='unavailable'&&<p className="warning" role="status">Temporary QQQ fill history failed integrity validation. Existing stock history remains available. The total P&amp;L subtotal is withheld until the separate QQQ ledger is verified.</p>}
        <p className="sub"><b>External cash flows</b> are excluded from the P&amp;L subtotal; the verified net flow amount and portfolio percentage return are unavailable from the saved evidence. This is an R6 Swing view and excludes personal Core activity. Recorded fees are included in verified fill-based realized P&amp;L and open-position cost basis. {data.excludedInvestments?.length ? `${integer(data.excludedInvestments.length)} closed period(s) remain excluded because their complete basis or proceeds are unverified.` : ''}</p>
      </section>

      <section aria-labelledby="performance-trades-heading">
        <h3 id="performance-trades-heading">Trades ({integer(tradeRows.length)})</h3>
        {tradeRows.length ? <div className="tradeList">{tradeRows.map((row,index)=><details className="tradeRow" key={`${row.symbol}-${row.entryDate}-${row.exitDate||'open'}-${index}`}>
          <summary><b>{row.symbol}{row.entryType==='Qualified Q5 reserve'?' · Q5 reserve':row.temporaryQqq===true?' · Temporary QQQ':''}</b><span>{row.status} · {date(row.entryDate)}{row.exitDate?` → ${date(row.exitDate)}`:''}</span><span>{integer(row.shares)} shares · entry {money(row.averageEntryPrice)} · {row.status==='Open'&&row.markStatus!=='verified-provider-mark'?'current price unavailable':money(row.displayPrice)}</span><strong className={Number.isFinite(row.realizedDollarPnl)?row.realizedDollarPnl>=0?'positive':'negative':''}>{money(row.realizedDollarPnl)}{Number.isFinite(row.returnPct)?` · ${percent(row.returnPct)}`:''}</strong></summary>
          <div className="tradeDetails"><p>Acquisition cost {money(row.acquisitionCost)} · proceeds {money(row.proceeds)} · recorded fees {money(row.fees)} · holding period {integer(row.holdingPeriodSessions)} sessions.</p><p>Entry methodology {row.methodology||'Unknown'} · entry type {row.entryType||'Unknown'} · exit {row.exitReason||'Position remains open'}.</p>
            {row.status==='Open'&&row.markStatus!=='verified-provider-mark'&&<p className="warning">Current value and unrealized return are unavailable because the provider mark is stale, missing, or not identity-verified.</p>}
            {row.transactions?.length?<div className="transactionList"><b>Saved transactions</b>{row.transactions.map((tx,txIndex)=><p key={`${tx.orderId||tx.date}-${txIndex}`}>{date(tx.date)} · {tx.side} {integer(tx.shares)} {tx.symbol} at {money(tx.price)} · fee {money(tx.fee)}{tx.reason?` · ${tx.reason}`:''}</p>)}</div>:<p>Individual saved transaction details were not preserved in this reporting source.</p>}
          </div>
        </details>)}</div>:<p>No completed or open R6 investment episodes are present in this saved record.</p>}
      </section>

      <details className="performanceDetails" open={detailsOpen} onToggle={event=>setDetailsOpen(event.currentTarget.open)}><summary>Show details</summary>
      {detailsOpen&&accountKey&&<R6ForwardReport accountKey={accountKey} refresh={forwardRefresh}/>}

      <section aria-labelledby="performance-method-comparison">
        <h3 id="performance-method-comparison">Methodology scorecards</h3>
        <p className="sub">The default is the combined current GT10/Q5 portfolio. It includes every verified ordinary selection and qualified reserve entered under the approved methodology.</p>
        <label className="methodPicker">Default comparison
          <select aria-label="Performance methodology comparison" value={selectedMethod} onChange={event => setSelectedMethod(event.target.value)}>
            <option value={CURRENT_METHOD}>{CURRENT_METHOD}</option>
            <option value="R6 GT10">R6 GT10</option>
            <option value="All history">All history</option>
            <option value="Legacy C1">Legacy C1</option>
            <option value="Original R6">Original R6</option>
            <option value="Unknown or transitional methodology">Unknown or transitional methodology</option>
          </select>
        </label>
        {comparisonActual?.completed === 0 && <p role="status">No completed investments under this methodology yet. Any open investments are displayed separately and excluded from completed statistics.</p>}
        {selectedMethod === CURRENT_METHOD && <p className="sub">The cached approved Q5 reference is the full combined portfolio, with {integer(reference.strategies['Approved Q5'].completed)} completed investments including 8 funded reserve investments. Ordinary-only and reserve-only actual subsets below are not compared with that full-portfolio benchmark.</p>}
        <div className="comparisonDesktop">
          <table className="comparisonTable"><thead><tr><th scope="col">Measure</th><th scope="col">Selected actual entries</th><th scope="col">Matching cached backtest</th></tr></thead><tbody>
            {comparisonMetrics.map(([label, key, format]) => <tr key={key}><th scope="row">{label}</th><td>{comparisonValue(comparisonActual, key, format)}</td><td>{comparisonBacktest ? comparisonValue(comparisonBacktest, key, format, true) : 'No like-for-like cached backtest'}</td></tr>)}
          </tbody></table>
        </div>
        <div className="comparisonMobile" aria-label="Selected methodology comparison">
          {comparisonMetrics.map(([label, key, format]) => <div className="compareLine" key={key}><b>{label}</b><span>Actual: {comparisonValue(comparisonActual, key, format)}</span><span>Backtest: {comparisonBacktest ? comparisonValue(comparisonBacktest, key, format, true) : 'No like-for-like cached backtest'}</span></div>)}
        </div>
        <div className="scorecardGrid">
          {allMethods.map(([method, result]) => <Scorecard key={method} label={method} result={result}
            benchmark={benchmarks[method] ? 'Matched cached portfolio benchmark available above.' : null} />)}
        </div>
        <h4>Current methodology entry-type scorecards</h4>
        <p className="sub">Entry type is fixed from the original saved entry selection. A reserve that later earns ordinary retention remains a reserve entry.</p>
        <div className="scorecardGrid">
          {Object.entries(currentEntryTypes).map(([entryType, result]) => <Scorecard key={entryType} label={entryType} result={result} />)}
        </div>
        <details className="scorecardReconciliation"><summary>Methodology and entry-type reconciliation</summary>
          <p>Methodology scorecards are mutually exclusive. Entry-type totals reconcile within each methodology. Reporting classifications do not change the underlying completed-investment economics.</p>
          <div className="reconciliationTable"><table><thead><tr><th>Methodology</th><th>Completed</th><th>Open</th><th>Entry-type completed total</th><th>Entry-type open total</th><th>Entry-type P&amp;L difference</th></tr></thead><tbody>
            {allMethods.filter(([method]) => method !== 'All history').map(([method, result]) => {
              const types = Object.values(methodTypes[method] || {});
              const completedTotal = types.reduce((sum, row) => sum + (row.completed || 0), 0);
              const openTotal = types.reduce((sum, row) => sum + (row.openInvestments || 0), 0);
              return <tr key={method}><th>{method}</th><td>{integer(result.completed)}</td><td>{integer(result.openInvestments)}</td><td>{integer(completedTotal)}</td><td>{integer(openTotal)}</td><td>{money(data.scorecardReconciliation?.entryTypeReconciliation?.[method]?.realizedPnlDifference)}</td></tr>;
            })}
          </tbody></table></div>
          <p>All methodologies reconcile to all-history completed count, open count and realized P&amp;L. Status {data.scorecardReconciliation?.methodologyTotalsReconcile && Object.values(data.scorecardReconciliation?.entryTypeReconciliation || {}).every(row => row.completedDifference === 0 && row.openDifference === 0 && row.realizedPnlDifference === 0) ? 'passed' : 'requires review'}.</p>
        </details>
      </section>

      <section aria-labelledby="completed-investments-heading">
        <h3 id="completed-investments-heading">Completed investments ({integer(data.completedInvestments?.length)})</h3>
        <p className="sub">One row per completed flat-to-flat security episode. Partial sales and participating allocations are aggregated once. Holding-period sessions include both entry and exit sessions.</p>
        <div className="investmentTableWrap"><table className="investmentTable"><thead><tr><th>Security</th><th>Entry</th><th>Exit</th><th>Acquisition cost</th><th>Net proceeds</th><th>Fees</th><th>Realized P&amp;L</th><th>Return</th><th>Holding</th><th>Entry methodology</th><th>Entry type</th><th>Protective methodology</th><th>Entry selection evidence</th><th>Documented exit reason</th><th>Exit methodology</th><th>Methodology changed?</th><th>Saved estimate variance</th></tr></thead><tbody>
          {(data.completedInvestments || []).map((row, index) => <tr key={`${row.symbol}-${row.entryDate}-${row.exitDate}-${index}`}>
            <th scope="row">{row.symbol}</th><td>{date(row.entryDate)}</td><td>{date(row.exitDate)}</td><td>{money(row.acquisitionCost)}</td><td>{money(row.proceeds)}</td><td>{money(row.fees)}</td><td className={row.realizedDollarPnl >= 0 ? 'positive' : 'negative'}>{money(row.realizedDollarPnl)}</td><td>{percent(row.returnPct)}</td><td>{integer(row.holdingPeriodSessions)} sessions</td><td>{row.methodology}</td><td>{row.entryType}</td><td>{row.protectiveMethodology}</td><td>{row.entrySelectionEvidence?.join(', ') || 'Not preserved in saved source evidence'}</td><td>{row.exitReason}</td><td>{row.exitMethodology}</td><td>{row.exitMethodologyDiffers === null ? 'Undetermined' : row.exitMethodologyDiffers ? 'Yes' : 'No'}</td><td>{row.estimatedExecutionAdverseDifference?.matchedOrders ? `${money(row.estimatedExecutionAdverseDifference.adverseDollarDifference)} across ${integer(row.estimatedExecutionAdverseDifference.matchedOrders)} orders` : 'No saved estimate to compare'}</td>
          </tr>)}
        </tbody></table></div>
        <div className="mobileEpisodes">
          {(data.completedInvestments || []).map((row, index) => <article className="episodeCard" key={`${row.symbol}-${row.entryDate}-${row.exitDate}-${index}`}>
            <div className="episodeHeader"><b>{row.symbol}</b><strong className={row.realizedDollarPnl >= 0 ? 'positive' : 'negative'}>{money(row.realizedDollarPnl)} · {percent(row.returnPct)}</strong></div>
            <dl><dt>Entry / exit</dt><dd>{date(row.entryDate)} → {date(row.exitDate)}</dd><dt>Acquisition cost</dt><dd>{money(row.acquisitionCost)}</dd><dt>Net proceeds</dt><dd>{money(row.proceeds)}</dd><dt>Fees</dt><dd>{money(row.fees)}</dd><dt>Holding period</dt><dd>{integer(row.holdingPeriodSessions)} sessions</dd><dt>Entry methodology</dt><dd>{row.methodology}<small>{row.methodologyEvidence}</small></dd><dt>Entry type</dt><dd>{row.entryType}<small>{row.entryTypeEvidence || 'Entry classification not preserved in saved evidence'}</small></dd><dt>Protective methodology</dt><dd>{row.protectiveMethodology}<small>{row.protectiveMethodologyEvidence}</small></dd><dt>Entry selection evidence</dt><dd>{row.entrySelectionEvidence?.join(', ') || 'Not preserved in saved source evidence'}</dd><dt>Exit reason</dt><dd>{row.exitReason}<small>{row.exitMethodologyEvidence}</small></dd><dt>Exit methodology</dt><dd>{row.exitMethodology}</dd><dt>Methodology changed?</dt><dd>{row.exitMethodologyDiffers === null ? 'Undetermined' : row.exitMethodologyDiffers ? 'Yes' : 'No'}</dd><dt>Saved estimate variance</dt><dd>{row.estimatedExecutionAdverseDifference?.matchedOrders ? `${money(row.estimatedExecutionAdverseDifference.adverseDollarDifference)} across ${integer(row.estimatedExecutionAdverseDifference.matchedOrders)} orders` : 'No saved estimate to compare'}</dd><dt>Operational incident evidence</dt><dd>{row.operationalFailureEvidence}</dd></dl>
          </article>)}
        </div>
      </section>

      <section aria-labelledby="excluded-investments-heading">
        <h3 id="excluded-investments-heading">Excluded completed periods ({integer(data.excludedInvestments?.length)})</h3>
        {(data.excludedInvestments || []).length ? <div className="detailList">{data.excludedInvestments.map(period => <article className="detailCard" key={period.id}><h4>{period.symbol} · {date(period.entryDate)} to {date(period.exitDate)}</h4><p><b>Why excluded</b> {period.reason}</p><p><b>Evidence needed</b> {period.evidenceRequired}</p></article>)}</div> : <p>No completed periods are excluded for incomplete lifecycle accounting.</p>}
      </section>

      <section aria-labelledby="open-investments-heading">
        <h3 id="open-investments-heading">Open investments ({integer(data.openInvestments)})</h3>
        {(data.openInvestmentDetails || []).length ? <div className="openGrid">{data.openInvestmentDetails.map(position => <article className="detailCard" key={position.symbol}>
          <h4>{position.symbol} · {integer(position.shares)} shares</h4><p>Entry date {date(position.entryDate)} · {position.methodology} · {position.entryType}</p>
          <p>Verified acquisition cost {money(position.acquisitionCost)} · Recorded realized P&amp;L to date {money(position.realizedPnlToDate)}</p>
          <p>Protective methodology {position.protectiveMethodology}</p>
          {position.markStatus === 'verified-provider-mark' ? <p>FMP mark {money(position.quote.price)} as of {position.quote.quoteAt?.replace('T', ' ').replace('Z', ' UTC')} · market value {money(position.marketValue)} · unrealized P&amp;L <b className={position.unrealizedDollarPnl >= 0 ? 'positive' : 'negative'}>{money(position.unrealizedDollarPnl)} ({percent(position.unrealizedReturnPct)})</b></p> : <p>Unrealized performance unavailable. The latest provider quote was missing, stale, or not identity-verified ({position.markStatus}).</p>}
          <small>Allocations {position.participatingAllocations?.join(', ') || 'not available'}. A provider mark is for reporting only and does not verify an execution price.</small>
        </article>)}</div> : <p>No open investments are in this saved account history.</p>}
      </section>

      <section aria-labelledby="methodology-activation-heading">
        <h3 id="methodology-activation-heading">Verified methodology activation</h3>
        <div className="detailList">{(data.methodologyActivation?.evidence || []).map(row => <article className="detailCard" key={row.date}><b>{row.date}</b><p>{row.event} · {row.effective}</p><small>Source {row.source}</small></article>)}</div>
        <p className="sub">The December 16 opening recovery review remains Original R6 because the first GT10 close occurred later that day. The December 18 formation and December 21 opening are the first combined GT10/Q5 purchase opportunity. Ordinary and qualified-reserve entries both belong to that combined methodology, and reserve type is retained from the original entry.</p>
      </section>

      <section aria-labelledby="investment-reconciliation-heading">
        <h3 id="investment-reconciliation-heading">Investment reconciliation</h3>
        <div className="detailCard"><p><b>Episode P&amp;L sum</b> {money(data.reconciliation?.verifiedPnlSum)} · <b>Dashboard total</b> {money(data.reconciliation?.summaryPnl)} · <b>Difference</b> {money(data.reconciliation?.difference)}</p>
          <p>{integer(data.reconciliation?.uniqueFillCount)} unique fill identities; {integer(data.reconciliation?.duplicateIdenticalFillCopiesIgnored)} identical duplicate copies ignored. Recorded fees {money(data.reconciliation?.recordedFillFees)}. Approved transaction-cash adjustments {money(data.reconciliation?.approvedStatementTradeCashAdjustments)}.</p>
          <p>Recorded dividend evidence {money(data.reconciliation?.recordedDividends)} ({data.reconciliation?.dividendEvidenceStatus}). Dividends are listed separately and are not assigned to investment episodes. This remains an owner-recorded ledger, not brokerage reconciliation.</p>
          {(data.reconciliation?.notes || []).map(note => <small className="note" key={note}>{note}</small>)}
        </div>
      </section>
      <p className="sub">Backtest references use cached completed simulations from {reference.sourcePeriod.from} through {reference.sourcePeriod.through}, including modeled transaction costs and recorded dividends. No simulations are run here. Entry selection quality or operational causation is not inferred from P&amp;L alone. Recorded selection, exit, and estimated execution evidence are shown where preserved. No linked operational incident is assumed without dated account-specific evidence.</p>
      <p className="sub">Completed periods aggregate partial fills and participating allocations until the account is flat. Only verified flat-to-flat basis and proceeds enter scorecards. Pre-adoption history without full original basis and proceeds stays excluded. Actual filled prices and fees govern actual accounting. Cached backtest values are reported without rerunning simulations. Percentages describe this owner-entered sample and are not brokerage or tax results.</p>
      </details>
    </>}
    <style jsx>{`
      .performance{display:grid;gap:14px;margin-top:16px;min-width:0}.performanceHead{display:flex;align-items:center;justify-content:space-between;gap:14px}.performanceHead h2{margin:0}.performanceHead p{margin:5px 0 0}.readOnlyNotice{margin:0;padding:10px 12px;border-left:3px solid #3975ad;background:#f1f6fb;color:#24394d}.performanceOverall,.tradeRow{min-width:0;border:1px solid #dbe3ee;border-radius:12px;padding:12px;background:#fff}.performanceOverall h3{margin-top:0}.performancePeriod,.benchmarkLine,.warning{margin:5px 0 10px;color:#53657f}.performanceValue{display:grid;gap:3px}.performanceValue>b,.performanceValue>strong{font-size:30px;line-height:1.15}.performanceValue>span{color:#53657f}.tradeList{display:grid;gap:8px}.tradeRow summary{display:grid;grid-template-columns:minmax(65px,.6fr) minmax(100px,1fr) minmax(160px,1.4fr) auto;align-items:center;gap:10px;cursor:pointer;list-style:none}.tradeRow summary::-webkit-details-marker{display:none}.tradeRow summary>*{min-width:0;overflow-wrap:anywhere}.tradeDetails{margin-top:10px;border-top:1px solid #dbe3ee;padding-top:8px}.tradeDetails p{margin:6px 0}.transactionList{margin-top:9px;padding-top:7px;border-top:1px solid #edf0f5}.performanceDetails{border-top:1px solid #dbe3ee;padding-top:10px}.performanceDetails>summary{cursor:pointer;font-weight:800}.methodPicker{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin:8px 0 12px;font-weight:800}.methodPicker select{max-width:100%}.comparisonDesktop,.investmentTableWrap{max-width:100%;overflow:auto}.comparisonTable{min-width:580px}.comparisonTable th:first-child{min-width:185px;position:sticky;left:0;z-index:1;background:#fff;box-shadow:2px 0 3px #0f172a12}.comparisonTable thead th:first-child{z-index:2;background:#f8fafc}.comparisonMobile{display:none}.scorecardGrid{display:grid;grid-template-columns:repeat(auto-fit,minmax(185px,1fr));gap:10px;margin-top:12px}.scorecard,.detailCard,.episodeCard{min-width:0;border:1px solid #dbe3ee;border-radius:12px;background:#fff;padding:12px}.scorecard h4,.detailCard h4{margin:0 0 6px}.scorecard p{margin:0 0 7px;color:#53657f}.scorecard>b{display:block;font-size:18px}.scorecard small{display:block;margin-top:3px;color:#64748b}.scorecardMetrics{display:grid;grid-template-columns:minmax(0,1.15fr) minmax(0,.85fr);gap:4px 8px;margin:10px 0 0}.scorecardMetrics dt{color:#53657f;overflow-wrap:anywhere}.scorecardMetrics dd{margin:0;text-align:right;font-weight:700;overflow-wrap:anywhere}.scorecardReconciliation{min-width:0}.reconciliationTable{max-width:100%;overflow:auto}.reconciliationTable table{min-width:620px;border-collapse:collapse}.reconciliationTable th,.reconciliationTable td{padding:7px;border-bottom:1px solid #dbe3ee;text-align:left}.investmentTable{min-width:1600px}.investmentTable th:first-child{position:sticky;left:0;z-index:1;background:#fff;box-shadow:2px 0 3px #0f172a12}.investmentTable thead th:first-child{z-index:2;background:#f8fafc}.investmentTable td,.investmentTable th{white-space:nowrap}.investmentTable td:nth-child(10),.investmentTable td:nth-child(11),.investmentTable td:nth-child(12),.investmentTable td:nth-child(13),.investmentTable td:nth-child(14){white-space:normal;min-width:150px}.positive{color:#15803d;font-weight:800}.negative{color:#b91c1c;font-weight:800}.mobileEpisodes{display:none}.episodeHeader{display:flex;justify-content:space-between;gap:10px}.episodeCard dl{display:grid;grid-template-columns:minmax(110px,.8fr) minmax(0,1.2fr);gap:5px 10px;margin:12px 0 0}.episodeCard dt{color:#64748b;font-weight:800}.episodeCard dd{margin:0;overflow-wrap:anywhere}.detailList,.openGrid{display:grid;gap:9px}.detailCard p{margin:6px 0}.detailCard small,.note{display:block;color:#64748b;margin-top:5px}.note{margin-top:8px}.performance h3{margin:6px 0}.performance section{min-width:0}@media(max-width:700px){.performanceHead{align-items:flex-start;flex-direction:column}.performanceHead button{width:100%}.tradeRow summary{grid-template-columns:minmax(0,1fr);gap:4px}.tradeRow summary strong{font-size:18px}.comparisonDesktop{display:none}.comparisonMobile{display:grid;gap:7px}.compareLine{display:grid;gap:3px;border:1px solid #dbe3ee;border-radius:9px;padding:9px 10px;overflow-wrap:anywhere}.compareLine>b{color:#111827}.compareLine span{color:#53657f}.investmentTableWrap{display:none}.mobileEpisodes{display:grid;gap:9px}.episodeCard{padding:11px}.episodeHeader{align-items:flex-start;flex-direction:column}.episodeCard dl{grid-template-columns:minmax(100px,.75fr) minmax(0,1.25fr)}.scorecardGrid{grid-template-columns:1fr}}
    `}</style>
  </section>;
}
