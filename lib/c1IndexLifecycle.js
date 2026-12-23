import { collectC1LiveInput } from './c1LiveInputProvider';
import { prepareStoredC1DatedBook, connectStoredC1DatedInput,enrichStoredC1WeeklySource } from './c1DatedBookStore';
import { latestCompletedMarketSessionDay, marketSessionDistance, previousMarketSessionDay } from './marketSession';
import { archiveC1IndexObservation, readC1IndexObservations } from './c1IndexObservationStore';
import { C1_SESSION_REVISION_REVIEW, C1_RECORDED_OPENING_REVIEW } from './c1SessionRevisionReview';

function selectObservation(observations, prior, day) {
  const review = C1_RECORDED_OPENING_REVIEW;
  if (day === review.currentSessionDate && prior.recordHash === review.priorRecordHash)
    return observations.find(row => row.observationHash === review.observationHash);
  return observations.at(-1);
}

// One daily observation, shared by both pages. Retrying collection never creates
// an alternate model or consumes a historical research checkpoint.
export async function refreshC1Index({ now = new Date(), prepare = prepareStoredC1DatedBook,
  collect = collectC1LiveInput, connect = connectStoredC1DatedInput, archive = archiveC1IndexObservation, readObservations = readC1IndexObservations, enrichWeekly, onStage = () => {} } = {}) {
  const producerStarted=Date.now();
  const weekly=async()=>{if(now.toISOString()<'2026-11-30')return {view:null,result:{status:'before-weekly-activation'}};
    // Weekly native-source work is supplementary to the independently prepared
    // daily index. Keep its failure from changing a current daily index into an
    // INDEX_UPDATE_FAILED state. The weekly evidence remains pending/unknown,
    // so its own fail-closed purchase gates are unchanged.
    onStage('weekly-source');
    try {
      const result=await (enrichWeekly||enrichStoredC1WeeklySource)({now,collect,budgetMs:Math.max(0,240000-(Date.now()-producerStarted))});
      const view=result.sourceDate?await prepare({now}):null;
      return {view:view&&result.sourceReadiness?.contract==='c1-weekly-source-readiness-v1'&&result.sourceReadiness.discretionaryAuthority===false?{...view,weeklySourceDiagnostic:result.sourceReadiness}:view,result};
    } catch {
      // Do not log provider or storage exception text. The normal preparation
      // has already returned a verified `prior` book at every call site.
      console.warn('[c1-index]',JSON.stringify({status:'pending',stage:'weekly-source',reason:'Preparation unavailable'}));
      return {view:null,result:{status:'pending',sourceDate:prior.sourceSessionDate,
        sourceReadiness:prior.weeklySourceDiagnostic}};
    }
  };
  onStage('prepare');
  const prior = await prepare({ now });
  const required = latestCompletedMarketSessionDay(now);
  if (prior.sourceSessionDate === required){const enriched=await weekly();return { status: 'already-current', ...prior,...enriched.view,weeklySource:enriched.result };}
  // Recover this reviewed contemporaneous capture before asking the provider
  // for a newer adjusted history. The normal connect guards still validate
  // immutable evidence and economic parity; no model record is overwritten.
  const review = C1_SESSION_REVISION_REVIEW;
  if (prior.recordHash === review.priorRecordHash && required === review.currentSessionDate) {
    onStage('recover');
    const observations = await readObservations(required, { now });
    const selected = observations.find(o => o.observationHash === review.observations.at(-1));
    if (!selected) throw new Error('Reviewed index observation unavailable; original preserved');
    const eligible = observations.filter(o => o.observedAt <= selected.observedAt);
    const view = await connect(selected.payload, { now: new Date(selected.observedAt), observations: eligible });
    return { status: 'advanced', ...view, recovered: [{ sessionDate: required, observationHash: selected.observationHash }] };
  }
  const recovered = [];
  let recoveryFailure, archivedFailure, blockedSessionDate = required;
  const recoveryError = (error, acquisition) => {
    if (error && typeof error === 'object') error.indexRecovery = {
      state: 'blocked', sessionDate: blockedSessionDate, acquisition,
      recoveredSessionDates: recovered.map(row => row.sessionDate)
    };
    return error;
  };
  // A restart must not require the provider to repeat already archived work.
  // Resume consecutive immutable observations through the same acceptance and
  // conditional-write boundary. Each successful session is its own checkpoint.
  try {
    if (marketSessionDistance(prior.sourceSessionDate, required) > 1) {
      const days = [];
      let day = previousMarketSessionDay(required);
      while (day > prior.sourceSessionDate && days.length < 5) {
        days.unshift(day); day = previousMarketSessionDay(day);
      }
      if (day !== prior.sourceSessionDate) throw new Error('Index recovery exceeds five missing sessions; original preserved');
      for (const date of days) {
        blockedSessionDate = date;
        onStage('archive-read');
        const observations = await readObservations(date, { now });
        // A reviewed transition uses its pinned observation. All other dates
        // use the latest contemporaneous observation and its original time.
        const selected = selectObservation(observations, prior, date);
        if (!selected) throw new Error('Missing archived index session: ' + date + '; no historical membership backfill');
        onStage('recover');
        await connect(selected.payload, { now: new Date(selected.observedAt),
          observations: observations.filter(row => row.observedAt <= selected.observedAt) });
        recovered.push({ sessionDate: date, observationHash: selected.observationHash });
      }
    }
  } catch (error) { recoveryFailure = error; }
  if (!recoveryFailure) {
    blockedSessionDate = required;
    let observations;
    onStage('archive-read');
    try { observations = await readObservations(required, { now }); }
    catch (error) { recoveryFailure = error; }
    if (observations) {
      const selected = selectObservation(observations, prior, required);
      if (selected) {
        onStage('recover');
        try {
          const view = await connect(selected.payload, { now: new Date(selected.observedAt),
            observations: observations.filter(row => row.observedAt <= selected.observedAt) });
          recovered.push({ sessionDate: required, observationHash: selected.observationHash });
          return { status: 'advanced', ...view, recovered };
        } catch (error) {
          archivedFailure = error;
          // A fresh independent observation may supply a missing confirmation.
          // It still faces every economic guard; a rejected archive is never
          // promoted merely because acquisition later fails.
        }
      }
    }
  }
  onStage('collect');
  let input;
  try { input = await collect({ universe: 'sp500', now, budgetMs: 240000 }); }
  catch (error) {
    // Keep the demonstrated rejection and its economic diagnostic when an
    // independent confirmation cannot be acquired. The outage did not clear it.
    const blocked = recoveryFailure || archivedFailure;
    if (blocked) { onStage('recover'); throw recoveryError(blocked, 'failed'); }
    throw error;
  }
  const completedAt = new Date();
  onStage('archive');
  const observationReceipt = await archive(input, { now: completedAt });
  onStage('connect');
  try {
    // Preserve today's actual observation even when an older session cannot
    // recover. Otherwise a temporary gap would discard every subsequent day.
    if (recoveryFailure) throw recoveryFailure;
    const observations = await readObservations(input.sourceSessionDate, { now: completedAt });
    const view = await connect(input, { now: completedAt, observations });
    const enriched=await weekly();return { status: 'advanced', ...view,...enriched.view,observationReceipt, recovered,weeklySource:enriched.result };
  } catch (error) {
    if (error && typeof error === 'object') error.indexObservation = observationReceipt;
    throw recoveryError(error, 'archived');
  }
}
