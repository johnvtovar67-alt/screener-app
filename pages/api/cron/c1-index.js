import { timingSafeEqual } from 'node:crypto';
import {refreshIndexNotices} from '../../../lib/c1IndexReconciliation';
import { refreshC1Index } from '../../../lib/c1IndexLifecycle';
import {observeC1ScheduledReadiness} from '../../../lib/c1ReadinessProbe';
import {safeC1ModelParityDiagnostic} from '../../../lib/c1ModelParityDiagnostic';
import {c1WeeklyProducerDiagnostic,c1WeeklySourceReadinessView} from '../../../lib/c1WeeklySourceReadiness';
import {collectC1FmpMembershipDiagnostic} from '../../../lib/c1FmpMembershipDiagnostic';

// Only application-owned messages enter logs. Never log arbitrary SDK errors,
// request headers, provider URLs/bodies, credentials, or portfolio data.
function failureDetail(error) {
  const message = String(error?.message || '');
  const known = [
    'Market data provider is not configured',
    'Market data provider request failed or timed out',
    'Market data provider returned invalid JSON',
    'Market data provider returned an empty or invalid result',
    'Live input acquisition stopped before completion',
    'Index membership or sectors changed during collection',
    'A new market session completed during collection; repeat the check',
    'Dated model storage identity unavailable',
    'Stored index universe mismatch',
    'The accepted index seed is missing or changed; no new baseline permitted',
    'Dated model record integrity failed; preserve the original',
    'A current, dated, provider-checked index input is required',
    'An existing model cannot switch index universes',
    'Previously accepted index input changed; original preserved',
    'Missing observed index session; no historical membership backfill',
    'Previous-session adjusted price anchors are required',
    'Dated model write conflict',
    'Current provider observation required for archive',
    'Index observation archive unavailable',
    'Index observation archive integrity failed',
    'Index observation recovery limit exceeded',
    'Invalid index observation recovery date',
    'Index recovery exceeds five missing sessions; original preserved',
    'Reviewed index observation unavailable; original preserved',
    'Index membership count is outside the declared range',
    'Invalid or duplicate index member',
    'Input observation timestamp is required',
    'Price history start date is required',
    'At least 253 benchmark sessions are required',
    'Current-session compilation did not complete',
    'Cannot determine next market session',
    'Incomplete forward session',
    'Invalid forward prices',
    'Forward observation timestamp unavailable',
    'No completed input sessions',
    'Forward decision timestamp unavailable or in the future',
    'Forward inputs are unordered or not current',
    'Unsupported forward model record',
    'Forward baseline execution predates observation or identity changed; original preserved',
    'Invalid diagnostic initialization window',
    'Missing forward session',
    'Execution before first eligible opening'
  ];
  if (known.includes(message)) return message;
  if (/^Missing archived index session: \d{4}-\d{2}-\d{2}; no historical membership backfill$/.test(message)) return message;
  if (/^Market data provider returned HTTP [1-5][0-9]{2}$/.test(message)) return message;
  if (/^(Corporate action, removal, or price revision requires reconciliation: |Provider returned malformed price rows for |Current sector is missing for |Price history is missing for |Invalid, unordered, or unadjusted price history for |Current completed price is missing for |Price history contains a session gap for )[A-Z0-9.^-]{1,20}$/.test(message)) return message;
  const name = ['BlobError', 'BlobAccessError', 'BlobNotFoundError', 'BlobStoreNotFoundError',
    'BlobStoreSuspendedError', 'BlobServiceNotAvailable', 'BlobRequestAbortedError',
    'BlobPreconditionFailedError', 'SyntaxError', 'TypeError', 'AbortError'].includes(error?.name)
    ? error.name : 'Error';
  return 'Unclassified ' + name;
}


// Log only typed index-price diagnostics, never arbitrary exception properties.
function anchorDiagnostic(error) {
  const detail = error?.priceAnchorMismatch;
  const date = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
  if (!detail || !date(detail.previousSessionDate) || !date(detail.currentSessionDate) ||
      !Array.isArray(detail.mismatches) || detail.mismatches.length > 600 ||
      detail.mismatchCount !== detail.mismatches.length) return undefined;
  const rows = detail.mismatches.filter(row =>
    typeof row?.symbol === 'string' && /^[A-Z][A-Z0-9.-]{0,15}$/.test(row.symbol) &&
    Number.isFinite(row.previousClose) && row.previousClose > 0 &&
    (row.observedPriorClose === null || (Number.isFinite(row.observedPriorClose) && row.observedPriorClose > 0)));
  if (rows.length !== detail.mismatches.length) return undefined;
  return { previousSessionDate: detail.previousSessionDate, currentSessionDate: detail.currentSessionDate,
    mismatchCount: rows.length, sample: rows.slice(0, 5).map(row => ({
      symbol: row.symbol, previousClose: row.previousClose, observedPriorClose: row.observedPriorClose,
      kind: row.observedPriorClose === null ? 'missing-anchor' : 'changed-price'
    })) };
}

function revisionDiagnostic(error) {
  const detail = error?.providerRevisionDiagnostic;
  const stages = ['record-integrity','universe','ledger','provider','membership','price-contract','endpoint',
    'previous-session','evidence','archive','changes','confirmation','model-parity','execution'];
  if (!detail || !stages.includes(detail.stage) ||
      (detail.unconfirmedCount !== undefined && (!Number.isInteger(detail.unconfirmedCount) ||
       detail.unconfirmedCount < 0 || detail.unconfirmedCount > 600))) return undefined;
  const modelParity = detail.stage === 'model-parity' ? safeC1ModelParityDiagnostic(detail.modelParity) : undefined;
  return { stage: detail.stage, ...(detail.unconfirmedCount === undefined ? {} :
    { unconfirmedCount: detail.unconfirmedCount }), ...(modelParity ? {modelParity} : {}) };
}

export const config = { maxDuration: 300 };

function observationDiagnostic(receipt) {
  if (receipt?.contract !== 'c1-index-observation-receipt-v1' ||
      !/^[a-f0-9]{64}$/.test(receipt.observationHash || '') ||
      !/^\d{4}-\d{2}-\d{2}$/.test(receipt.sourceSessionDate || '') || receipt.acceptedModelInput !== false) return undefined;
  return { observationHash: receipt.observationHash, sourceSessionDate: receipt.sourceSessionDate, acceptedModelInput: false };
}
function recoveryDiagnostic(error) {
  const r=error?.indexRecovery,date=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v);
  if(r?.state!=='blocked'||!date(r.sessionDate)||!['failed','archived'].includes(r.acquisition)||
      !Array.isArray(r.recoveredSessionDates)||r.recoveredSessionDates.length>6||
      !r.recoveredSessionDates.every(date)||new Set(r.recoveredSessionDates).size!==r.recoveredSessionDates.length||
      r.recoveredSessionDates.some((day,i)=>day>r.sessionDate||(i&&day<=r.recoveredSessionDates[i-1])))return undefined;
  return {state:'blocked',sessionDate:r.sessionDate,acquisition:r.acquisition,recoveredSessionDates:[...r.recoveredSessionDates]};
}
function recoveredDiagnostic(result) {
  const rows=result?.recovered;
  if(!Array.isArray(rows)||rows.length>6||rows.some((row,i)=>
      !/^\d{4}-\d{2}-\d{2}$/.test(row?.sessionDate||'')||
      !/^[a-f0-9]{64}$/.test(row?.observationHash||'')||
      (i&&row.sessionDate<=rows[i-1].sessionDate))||
      rows.some(row=>row.sessionDate>result.sourceSessionDate)||
      (rows.length&&rows.at(-1).sessionDate!==result.sourceSessionDate&&
       observationDiagnostic(result.observationReceipt)?.sourceSessionDate!==result.sourceSessionDate))return undefined;
  return rows.map(row=>({sessionDate:row.sessionDate,observationHash:row.observationHash}));
}
export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    console.error('[c1-index]', JSON.stringify({ status: 'failed', stage: 'configuration', reason: 'CRON_SECRET is not configured' }));
    return res.status(503).json({ error: 'Index collection is not configured' });
  }
  const supplied = Buffer.from(String(req.headers.authorization || ''));
  const expected = Buffer.from('Bearer ' + secret);
  if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected))
    return res.status(401).json({ error: 'Unauthorized' });
  const startedAt=Date.now();
  let stage = 'prepare';
  // Collect public notices independently even if model acquisition is blocked.
  const indexNotices=refreshIndexNotices().catch(error=>{
    console.warn('[c1-index-notices]', JSON.stringify({status:'unavailable',stage:['PUBLIC_COLLECTION','STORAGE_READ'].includes(error?.indexStage)?error.indexStage:'EVIDENCE_PUBLICATION',sourceKind:['SP_PRESS','WIRE_ARCHIVE','WIRE_RELEASE'].includes(error?.indexSourceKind)?error.indexSourceKind:undefined,sourceCode:/^(TIMEOUT|NETWORK|HTTP_[1-5][0-9]{2}|COVERAGE|ARCHIVE_FORMAT|SOURCE_FORMAT|UNKNOWN)$/.test(error?.indexSourceCode||'')?error.indexSourceCode:undefined}));
  });
  try {
    const result = await refreshC1Index({ onStage(next) {
      stage = next;
      console.info('[c1-index]', JSON.stringify({ status: 'running', stage }));
    } });
    let membershipDiagnostic = null;
    if ((result.status === 'advanced' || (result.status === 'already-current' && new Date().getUTCMinutes()<15)) && typeof collectC1FmpMembershipDiagnostic === 'function') {
      try {
        membershipDiagnostic = await collectC1FmpMembershipDiagnostic({ now: new Date() });
      } catch {
        // Subscription diagnostics are observational and must never fail index collection.
        membershipDiagnostic = {
          contract: 'c1-fmp-membership-diagnostic-v1',
          status: 'unavailable',
          source: 'FMP',
          failureCode: 'DIAGNOSTIC_UNAVAILABLE',
          executable: false
        };
      }
    }
    await indexNotices;
    stage = 'response';
    const body = { status: result.status, universe: result.universe,
      sourceSessionDate: result.sourceSessionDate, sourceHash: result.sourceHash,
      recordHash: result.recordHash, decisionId: result.decisionSnapshot.decisionId,
      executable: false, activationAuthorized: false,weeklySource:c1WeeklyProducerDiagnostic(result.weeklySource),weeklySourceDiagnostic:c1WeeklySourceReadinessView(result.weeklySourceDiagnostic) };
    console.info('[c1-index]', JSON.stringify({ status: 'succeeded', sourceSessionDate: result.sourceSessionDate, observation: observationDiagnostic(result.observationReceipt), recovered: recoveredDiagnostic(result),weeklySource:body.weeklySource,weeklySourceDiagnostic:body.weeklySourceDiagnostic }));
    if(membershipDiagnostic)console.info('[c1-fmp-membership]',JSON.stringify(membershipDiagnostic));
    if(Date.now()-startedAt<280000)await observeC1ScheduledReadiness({index:result,deadlineMs:Math.min(Date.now()+25000,startedAt+290000)});
    return res.status(200).json(body);
  } catch (error) {
    await indexNotices;
    console.error('[c1-index]', JSON.stringify({ status: 'failed', stage, reason: failureDetail(error),
      providerRevision: revisionDiagnostic(error), priceAnchors: anchorDiagnostic(error),
      recovery: recoveryDiagnostic(error),
      observation: observationDiagnostic(error?.indexObservation) }));
    if(Date.now()-startedAt<280000)await observeC1ScheduledReadiness({indexFailed:true,deadlineMs:Math.min(Date.now()+25000,startedAt+290000)});
    return res.status(503).json({ status: 'index-unavailable', executable: false,
      error: String(error?.message || 'Index collection failed').slice(0, 220) });
  }
}
