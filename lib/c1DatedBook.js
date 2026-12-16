import { createHash } from 'node:crypto';
import { advanceC1ForwardModel } from './c1ForwardModel';
import { buildC1DecisionSnapshot } from './c1DecisionSnapshot';
import { compareC1Holdings } from './c1HoldingsComparison';
import { latestCompletedMarketSessionDay, marketSessionDistance } from './marketSession';
import { C1_LIVE_INPUT_CONTRACT } from './c1LiveInput';
import { reconcileC1UnexposedBaseline } from './c1BaselineReconciliation';
import {certifyC1WeeklySupplement,verifyC1WeeklySupplement} from './c1WeeklySource';
import {c1WeeklySourceReadiness} from './c1WeeklySourceReadiness';

export const C1_DATED_BOOK_CONTRACT = 'c1-dated-index-book-v1';
export const C1_R6_DATED_BOOK_CONTRACT = 'c1-dated-index-book-r6-source-v1';
function stable(value) {
  if (Array.isArray(value)) return value.map(stable);
  if (value && typeof value === 'object') return Object.fromEntries(Object.keys(value).sort().map(key => [key, stable(value[key])]));
  return value;
}
const digest = value => createHash('sha256').update(JSON.stringify(stable(value))).digest('hex');
const clone = value => JSON.parse(JSON.stringify(value));
function inputIdentity(input) {
  // Re-observing an unchanged close is not a data revision. Its FIRST actual
  // observation time remains on the accepted session and the model book.
  const { decisionAt, ...session } = clone(input.session);
  const observationSeconds = Math.floor(Date.parse(input.observedAt) / 1000);
  for (const key of ['signals', 'positionSignals']) for (const row of session[key] || []) {
    if (row.timestamp === observationSeconds) delete row.timestamp;
  }
  return digest({ contract: input.contract, universe: input.universe, session, metadata: input.metadata });
}
function verifyRecord(record, hash = digest) {
  const { recordHash, ...content } = record;
  if (![C1_DATED_BOOK_CONTRACT,C1_R6_DATED_BOOK_CONTRACT].includes(record.contract) || hash(content) !== recordHash || !record.captures?.length)
    throw new Error('Dated model record integrity failed; preserve the original');
}
function withWeeklySourceCertificate(record,input,now){
  if(!input.weeklySupplement)return record;
  const supplement=verifyC1WeeklySupplement(input.weeklySupplement),existing=[...(record.weeklySourceCertificates||[])].reverse().find(row=>row.sourceDate===supplement.sourceDate)||
    (record.weeklySourceProgress?.sourceDate===supplement.sourceDate?record.weeklySourceProgress:null);
  if(existing){
    if(existing.supplement.contentSHA256===supplement.contentSHA256)return record;
    // An already certified source is immutable. A later vendor revision cannot
    // overwrite the feature facts used by an issued plan.
    if(existing.nativeAcquisitionComplete)return withWeeklySourceAttempt(record,supplement,'certified-weekly-source-preserved',now);
    const old=existing.supplement;
    if(JSON.stringify(old.receipt)!==JSON.stringify(supplement.receipt)||old.compiledSessionContentSHA256!==supplement.compiledSessionContentSHA256||old.formation.inputSHA256!==supplement.formation.inputSHA256||
      JSON.stringify(old.nativeScan.requiredSymbols)!==JSON.stringify(supplement.nativeScan.requiredSymbols)||Object.keys(old.nativeEvidence).some(symbol=>JSON.stringify(old.nativeEvidence[symbol])!==JSON.stringify(supplement.nativeEvidence[symbol])))
      return withWeeklySourceAttempt(record,supplement,'pending-weekly-source-identity-mismatch',now);
  }
  let certificate;
  try{certificate=certifyC1WeeklySupplement({book:record,input,supplement,now});}
  catch(error){
    if(error.message!=='Original archived F raw or compiled source does not match; weekly evidence remains UNKNOWN')throw error;
    return withWeeklySourceAttempt(record,supplement,'original-archived-source-identity-mismatch',now);
  }
  const {recordHash,weeklySourceProgress,...content}=record,next={...content,contract:C1_R6_DATED_BOOK_CONTRACT,minimumSourceReader:'c1-r6-source-v1',
    ...(certificate.nativeAcquisitionComplete?{weeklySourceCertificates:[...(record.weeklySourceCertificates||[]),certificate]}:{weeklySourceProgress:certificate})};
  return {...next,recordHash:digest(next)};
}
export function acceptC1WeeklySourceSupplement(record,input,now=new Date()){
  verifyRecord(record);
  if(!input?.weeklySupplement||input.sourceSessionDate>latestCompletedMarketSessionDay(now)||input.session?.date!==input.sourceSessionDate)throw new Error('Archived same-F supplemental source required');
  return withWeeklySourceCertificate(record,input,now);
}
function withWeeklySourceAttempt(record,supplement,reason,now){
  if((record.weeklySourceAttempts||[]).some(row=>row.supplementSHA256===supplement.contentSHA256&&row.reason===reason))return record;
  const {recordHash,...content}=record,next={...content,weeklySourceAttempts:[...(record.weeklySourceAttempts||[]),{sourceDate:supplement.sourceDate,supplementSHA256:supplement.contentSHA256,reason,status:'UNKNOWN',observedAt:now.toISOString()}]};
  return {...next,recordHash:digest(next)};
}
export function acceptC1DatedInput(prior, input, now = new Date(), { observations = [] } = {}) {
  const required = latestCompletedMarketSessionDay(now);
  if (input?.contract !== C1_LIVE_INPUT_CONTRACT || !['nasdaq', 'sp500'].includes(input.universe) ||
      input.sourceSessionDate !== required || input.session?.date !== required ||
      input.session.decisionAt !== input.observedAt || !Number.isFinite(Date.parse(input.observedAt)) ||
      Date.parse(input.observedAt) > now.getTime() || input.sourceReceipt?.membershipCheckedTwice !== true)
    throw new Error('A current, dated, provider-checked index input is required');
  // Only immutable, contemporaneous provider records can support a correction.
  // These options are server-owned; the input payload cannot assert its own review.
  for (const observation of observations) {
    const payload = observation?.payload;
    if (!payload || observation.contract !== 'c1-index-observation-v1' ||
        observation.acceptedModelInput !== false || observation.executable !== false ||
        createHash('sha256').update(JSON.stringify(payload)).digest('hex') !== observation.observationHash ||
        payload.contract !== C1_LIVE_INPUT_CONTRACT || payload.universe !== input.universe ||
        observation.sourceSessionDate !== required || payload.sourceSessionDate !== required ||
        payload.session?.date !== required || observation.observedAt !== payload.observedAt ||
        payload.session.decisionAt !== payload.observedAt ||
        !Number.isFinite(Date.parse(payload.observedAt)) || Date.parse(payload.observedAt) > now.getTime() ||
        latestCompletedMarketSessionDay(new Date(payload.observedAt)) !== required ||
        payload.sourceReceipt?.membershipCheckedTwice !== true)
      throw new Error('Index correction observation integrity failed');
  }
  const hash = inputIdentity(input);
  let reconciliation;
  if (prior) {
    verifyRecord(prior);
    if (prior.universe !== input.universe) throw new Error('An existing model cannot switch index universes');
    const captured = prior.captures.find(row => row.sessionDate === required);
    if (captured) {
      if (captured.hash !== hash) throw new Error('Previously accepted index input changed; original preserved');
      return withWeeklySourceCertificate(prior,input,now);
    }
    const previous = prior.model.sessions.at(-1);
    if (marketSessionDistance(previous.date, required) !== 1) throw new Error('Missing observed index session; no historical membership backfill');
    const anchors = input.priorSessionPrices;
    if (anchors?.date !== previous.date) throw new Error('Previous-session adjusted price anchors are required');
    // Splits, distributions and vendor corrections can change the price basis.
    // Never apply newly adjusted quotes to old virtual shares without a
    // separately reconciled corporate-action transition.
    const mismatches = [];
    for (const row of previous.prices) {
      const value = anchors.closes?.[row.symbol];
      if (!Number.isFinite(value) || Math.abs(value - row.close) > 1e-8 * Math.max(1, row.close))
        mismatches.push({ symbol: row.symbol, previousClose: row.close,
          observedPriorClose: Number.isFinite(value) ? value : null });
    }
    if (mismatches.length) {
      const error = new Error('Corporate action, removal, or price revision requires reconciliation: ' + mismatches[0].symbol);
      error.priceAnchorMismatch = { previousSessionDate: previous.date, currentSessionDate: required,
        mismatchCount: mismatches.length, mismatches };
      try {
        reconciliation = reconcileC1UnexposedBaseline(prior, input, now, digest, advanceC1ForwardModel, observations);
      } catch (cause) {
        // Unreviewed revisions and failed parity retain the original rejection.
        if (cause?.providerRevisionDiagnostic) error.providerRevisionDiagnostic = cause.providerRevisionDiagnostic;
        throw error;
      }
    }
  }
  const model = reconciliation?.model || advanceC1ForwardModel(prior?.model || null, [input.session], now, { completedCloseQueue: true });
  const content = { contract: prior?.contract||C1_DATED_BOOK_CONTRACT, universe: input.universe,
    ...(prior?.minimumSourceReader?{minimumSourceReader:prior.minimumSourceReader}:{}),
    ...(prior?.weeklySourceCertificates?{weeklySourceCertificates:clone(prior.weeklySourceCertificates)}:{}),
    ...(prior?.weeklySourceProgress?{weeklySourceProgress:clone(prior.weeklySourceProgress)}:{}),
    ...(prior?.weeklySourceAttempts?{weeklySourceAttempts:clone(prior.weeklySourceAttempts)}:{}),
    ...((prior?.reconciliations || reconciliation) ? { reconciliations: [
      ...(prior?.reconciliations || []), ...(reconciliation ? [reconciliation.audit] : [])] } : {}),
    captures: [...(prior?.captures || []), { sessionDate: required, hash,
      observedAt: input.observedAt, sourceReceipt: clone(input.sourceReceipt) }], model };
  return withWeeklySourceCertificate({ ...content, recordHash: digest(content) },input,now);
}
export function c1DatedBookView(record, holdings = [], now = new Date()) {
  verifyRecord(record);
  return verifiedBookView(record, holdings, now);
}
// Only for freshly parsed JSON. Walk the same canonical key order as stable()
// while freezing each original node, without building a second entire book.
// A null prototype keeps "__proto__" an ordinary JSON field.
function frozenIndexDigest(content) {
  const text = JSON.stringify(content, (_key, value) => {
    if (!value || typeof value !== 'object') return value;
    Object.freeze(value);
    if (Array.isArray(value)) return value;
    const sorted = Object.create(null);
    for (const key of Object.keys(value).sort()) sorted[key] = value[key];
    return sorted;
  });
  return createHash('sha256').update(text).digest('hex');
}
export function createC1IndexJSONReader(text) {
  if (typeof text !== 'string') throw new Error('Serialized index required');
  const record = JSON.parse(text);
  if (record.universe !== 'sp500') throw new Error('Stored index universe mismatch');
  verifyRecord(record, frozenIndexDigest);
  Object.freeze(record);
  return { record, read: now => ({ record, view: verifiedBookView(record, [], now) }) };
}
function verifiedBookView(record, holdings, now) {
  const capture = record.captures.at(-1), current = capture.sessionDate === latestCompletedMarketSessionDay(now);
  const inputArchive = { status: 'captured', sessionDate: capture.sessionDate,
    firstHash: capture.hash, observedHash: capture.hash, firstObservedAt: capture.observedAt,
    sourcePointInTime: false };
  const model = { ...record.model.summary, status: current ? 'paper-only' : 'stale',
    cohort: record.universe, inputArchive };
  const decision = buildC1DecisionSnapshot({ model, inputArchive, sourceSessionDate: capture.sessionDate, now });
  return { contract: C1_DATED_BOOK_CONTRACT, universe: record.universe, sourceSessionDate: capture.sessionDate,
    firstObservedAt: capture.observedAt, sourceHash: capture.hash, recordHash: record.recordHash,
    model, decisionSnapshot: decision,weeklySourceDiagnostic:c1WeeklySourceReadiness(record),
    holdingsComparison: compareC1Holdings(holdings, model, decision),
    executable: false, activationAuthorized: false, orders: [],
    ...(record.contract===C1_R6_DATED_BOOK_CONTRACT?{weeklySourceReadiness:{contract:'c1-r6-source-readiness-v1',minimumReader:record.minimumSourceReader,
      certificateDates:(record.weeklySourceCertificates||[]).map(row=>row.sourceDate),pendingSourceDate:record.weeklySourceProgress?.sourceDate??null,
      sourceCaptureHashesPreserved:true,financialAccountParity:'NOT_CLAIMED'}}:{}),
    limitations: ['Existing account holdings are compared, not adopted as historical model sleeve fills.',
      'This connection does not supply account-sized orders or authorize trading.'] };
}
