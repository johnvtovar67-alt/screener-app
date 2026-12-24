import {useCallback, useEffect, useState} from 'react';
import reference from '../data/r6-performance-reference.json';

const money = value => Number.isFinite(value) ? value.toLocaleString('en-US', {style: 'currency', currency: 'USD', maximumFractionDigits: 0}) : '—';
const percent = value => Number.isFinite(value) ? `${value >= 0 ? '+' : ''}${value.toFixed(2)}%` : '—';
const integer = value => Number.isFinite(value) ? value.toLocaleString('en-US') : '—';
const actualValue = (summary, key, format = integer) => summary ? format(summary[key]) : '—';

export default function C1PerformanceTab({accountKey = ''}) {
  const [state, setState] = useState({status: 'idle', data: null, message: ''});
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
  const summary = state.data?.summary;
  const rows = [
    ['Completed investments', actualValue(summary, 'completed'), integer(reference.strategies.GT10.completed), integer(reference.strategies['Approved Q5'].completed)],
    ['Profitable', actualValue(summary, 'wins'), integer(reference.strategies.GT10.wins), integer(reference.strategies['Approved Q5'].wins)],
    ['Unprofitable', actualValue(summary, 'losses'), integer(reference.strategies.GT10.losses), integer(reference.strategies['Approved Q5'].losses)],
    ['Breakeven', actualValue(summary, 'breakeven'), integer(reference.strategies.GT10.breakeven), integer(reference.strategies['Approved Q5'].breakeven)],
    ['Win rate', actualValue(summary, 'winRatePct', percent), percent(reference.strategies.GT10.winRatePct), percent(reference.strategies['Approved Q5'].winRatePct)],
    ['Average net return per investment', actualValue(summary, 'averageReturnPct', percent), percent(reference.strategies.GT10.averageReturnPct), percent(reference.strategies['Approved Q5'].averageReturnPct)],
    ['Median net return per investment', actualValue(summary, 'medianReturnPct', percent), percent(reference.strategies.GT10.medianReturnPct), percent(reference.strategies['Approved Q5'].medianReturnPct)],
    ['Average winning investment return', actualValue(summary, 'averageWinReturnPct', percent), percent(reference.strategies.GT10.averageWinReturnPct), percent(reference.strategies['Approved Q5'].averageWinReturnPct)],
    ['Median winning investment return', actualValue(summary, 'medianWinReturnPct', percent), percent(reference.strategies.GT10.medianWinReturnPct), percent(reference.strategies['Approved Q5'].medianWinReturnPct)],
    ['Average losing investment return', actualValue(summary, 'averageLossReturnPct', percent), percent(reference.strategies.GT10.averageLossReturnPct), percent(reference.strategies['Approved Q5'].averageLossReturnPct)],
    ['Median losing investment return', actualValue(summary, 'medianLossReturnPct', percent), percent(reference.strategies.GT10.medianLossReturnPct), percent(reference.strategies['Approved Q5'].medianLossReturnPct)],
    ['Profit factor', actualValue(summary, 'profitFactor', value => Number.isFinite(value) ? value.toFixed(2) : '—'), reference.strategies.GT10.profitFactor.toFixed(2), reference.strategies['Approved Q5'].profitFactor.toFixed(2)],
    ['Total realized net P&L', actualValue(summary, 'totalNetRealizedPnl', money), 'Different simulated capital base', 'Different simulated capital base'],
  ];
  return <section className="card" aria-label="R6 investment performance" data-read-only="true" style={{display: 'grid', gap: 14, marginTop: 16}}>
    <div className="section" style={{alignItems: 'center', gap: 14}}>
      <div><h2>Performance</h2><p className="sub">Owner-recorded completed investments compared with the existing GT10 and approved Q5 historical simulations.</p></div>
      <button type="button" onClick={load} disabled={state.status === 'loading'}>{state.status === 'loading' ? 'Loading…' : 'Refresh performance'}</button>
    </div>
    <p style={{margin: 0, padding: '10px 12px', borderLeft: '3px solid #3975ad', background: '#f1f6fb', color: '#24394d'}}>Read-only view. Opening this tab only reads saved C1 investment history. It does not place trades, record fills, or change account data.</p>
    {!accountKey && <div className="card" role="status"><b>Connect your existing saved portfolio to view recorded investments.</b><p className="sub">This view uses the sync key already saved in this browser. It does not connect to a brokerage.</p></div>}
    {state.status === 'loading' && <p role="status">Loading saved investment history…</p>}
    {state.status === 'error' && <div className="card" role="status"><b>Performance data unavailable</b><p>{state.message}</p></div>}
    {state.status === 'ready' && <>
      <p className="sub">Saved account history as of {state.data.asOfSession}. Actual rows are based on owner-recorded fills and are not brokerage-reconciled.</p>
      <div className="scroll"><table><thead><tr><th>Measure</th><th>Saved C1 account</th><th>GT10 backtest</th><th>Approved Q5 backtest</th></tr></thead><tbody>{rows.map(([label, actual, gt10, q5]) => <tr key={label}><th scope="row">{label}</th><td>{actual}</td><td>{gt10}</td><td>{q5}</td></tr>)}</tbody></table></div>
      <p className="sub">Completed actual investments: {integer(summary?.completed)}. Open investments excluded: {integer(state.data.openInvestments)}. Completed periods with incomplete adopted cost basis excluded: {integer(state.data.unverifiedCompletedPeriods)}.</p>
      <p className="sub">Historical reference period: {reference.sourcePeriod.from} through {reference.sourcePeriod.through}. It includes modeled transaction costs and recorded dividends. Actual trade returns include recorded fill fees and approved cash-history adjustments where available. Dividends not allocated to an individual investment episode are excluded. Actual results are a small owner-entered sample and may have different sizing, dates, fills, fees, or account restrictions. Historical outcomes do not predict future results.</p>
    </>}
    <details><summary>Comparison definitions and limitations</summary><p>Actual investment episodes aggregate partial sales and allocations until a security is fully closed. Only periods with verified recorded lifecycle basis and finite net realized P&amp;L are included. Pre-adoption holdings without a complete verified lifecycle basis remain excluded. Backtest values reuse existing completed GT10 and Q5 simulation summaries. The display does not rerun simulations. Backtest P&amp;L dollars are not compared because simulated and actual account capital can differ. These records are not a brokerage statement or tax report.</p></details>
  </section>;
}
