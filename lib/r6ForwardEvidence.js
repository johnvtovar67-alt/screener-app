// Normalize in memory only. Never serialize a plan, book, account, user reason,
// trade identifier or credential into a forward report. A selection, issued
// instruction, and owner-recorded fill are three distinct pieces of evidence.
import { createHash } from 'node:crypto';
import { isUsMarketSessionDay, previousMarketSessionDay } from './marketSession.js';

const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const list = v => Array.isArray(v) ? v : [];
const symbolOK = s => typeof s === 'string' && /^[A-Z][A-Z0-9.-]{0,14}$/.test(s);
const sleeveOf = s => ['base', 'cooldown15', 'sector40'].includes(s) ? s : null;
const quantity = n => Number.isSafeInteger(n) && n > 0 ? n : null;
const session = d => typeof d === 'string' && /^20\d\d-\d\d-\d\d$/.test(d) &&
  Number.isFinite(Date.parse(d)) && new Date(d).toISOString().slice(0, 10) === d && isUsMarketSessionDay(d);
const opening = d => session(d) && d >= '2026-12-01';
function following(d) {
  if (!session(d)) return null;
  const cursor = new Date(d);
  for (let i = 0; i < 10; i++) {
    cursor.setUTCDate(cursor.getUTCDate() + 1);
    const date = cursor.toISOString().slice(0, 10);
    if (session(date)) return date;
  }
  return null;
}
function reasonCode(value) {
  if (value === 'Personal purchase restriction') return 'personal-purchase-restriction';
  if (value === 'Strong Buy') return 'strong-buy';
  if (value === 'Buy') return 'buy';
  if (value === 'full-weekly-same-D-active-exit') return 'full-weekly-same-d-active-exit';
  if (value === 'full-weekly-confirmed-R1-exits-pending') return 'full-weekly-confirmed-r1-exits-pending';
  // Human-entered notes, unstructured provider messages and credentials stay private.
  return typeof value === 'string' && /^(?:r6|account|full-weekly|opening|event|initial|invalidation|verified|universe|ratcheted|profit|portfolio|recent|early|weekly|brokerage|cash|whole|purchase|quote|stock|price|sector|entry|target|capacity|insufficient|current|minimum|maximum|additional|personal|operational|company|cooldown|execution|gap|stop|owner|trend|reserve|replaced|unknown|selection)(?:-[a-z0-9]+){1,12}$/.test(value)
    ? value : 'unspecified';
}
function directRole(order) {
  const selections = [order?.selection, order?.sourceSelection, order?.weeklySelection, order?.selectionType];
  if (order?.q5Reserve === true || order?.reserve === true || selections.includes('qualified-reserve')) return 'reserve';
  if (order?.q5Reserve === false || selections.some(s => ['ordinary','F-held-within-rank-six','original-full-eligible-traversal'].includes(s))) return 'ordinary';
  return 'unknown';
}
function checkDigest(record, field) {
  if (!record?.[field]) return;
  const { [field]: digest, ...body } = record;
  if (hash(body) !== digest) throw new Error('R6 evidence checksum mismatch');
}

// Call only for a complete checked review. A missing offer is never proof
// of cancellation or execution. Preserve the original observation unchanged.
export function changedProposals(priorEvents, currentEvents, sessionDate) {
  if (!opening(sessionDate) || !Array.isArray(currentEvents)) return [];
  const issued = e => e?.date === sessionDate && e.status === 'issued' &&
    ['buy','sell','conditional'].includes(e.kind) && e.id && e.proposalId;
  const prior = list(priorEvents);
  const finished = new Set(prior.filter(e => e?.date === sessionDate && e.priorId).map(e => e.priorId));
  const current = currentEvents.filter(issued);
  const ids = new Set(current.map(e => e.id)), proposals = new Set(current.map(e => e.proposalId));
  const changes = [];
  for (const event of prior) {
    if (!issued(event) || ids.has(event.id) || finished.has(event.id)) continue;
    const status = proposals.has(event.proposalId) ? 'superseded' : 'no-longer-listed';
    const {id:priorId,date,sourceDate,symbol,kind,role,sleeve,orderId,shares,reason,proposalId,side,action,fraction,triggerPrice} = event;
    changes.push({id:hash([priorId,status]),priorId,date,sourceDate,symbol,kind,role,sleeve,orderId,
      shares,reason,proposalId,side,action,fraction,triggerPrice,status});
    finished.add(priorId);
  }
  return changes;
}

export function forwardEvidence({ view, account } = {}) {
  const events = new Map(), roles = new Map(), fills = new Map();
  const state = account?.weeklyState;
  checkDigest(state, 'stateSHA256');
  const review = view?.manualRecommendations, plan = view?.openingPlan;
  const policy = view?.weeklyPolicy || view?.decision?.weeklyPolicy;
  const records = [...list(account?.records), account?.intradayActivity].filter(row => opening(row?.date));
  const retained = list(account?.issuedC1Entries).filter(row => opening(row?.date));
  const evidencePlan = record => record.executionEvidence || record.recordingEvidence || record.plan;
  const key = (date, symbol) => date + '/' + symbol;
  function emit({ date, sourceDate, symbol, kind, status, side = null, role = 'unknown',
    sleeve = null, shares = null, orderId = null, reason = null, fillId = null, ...details }) {
    if (!opening(date) || !symbolOK(symbol)) return;
    const proposalId = hash([date, symbol, sleeve, side, kind]);
    // A partial fill in a different sleeve can change Buy to Add with the
    // same sequence number, quantity and symbol. Preserve both observations.
    const id = fillId || hash([proposalId, orderId, shares, reason, status, details.action || null, details.triggerPrice || null]);
    const event = { id, date, sourceDate:session(sourceDate) ? sourceDate : null, symbol, kind, role, sleeve, orderId, shares, reason, status,
      proposalId, side, ...details };
    if (!events.has(id) || events.get(id).role === 'unknown') events.set(id, event);
  }
  // F is the source close. Its immediate successor is the opening, even if
  // policy.nextScheduledOpeningDate has already advanced to the NEXT review.
  function slate(sourceDate, date, targets, q5, ranks = []) {
    if (!opening(date) || previousMarketSessionDay(date) !== sourceDate) return;
    for (const symbol of list(targets)) {
      if (!symbolOK(symbol)) continue;
      const rank = list(ranks).find(item => item?.symbol === symbol);
      const role = q5?.reserve?.symbol === symbol || rank?.selection === 'qualified-reserve' ? 'reserve' : 'ordinary';
      const token = key(date, symbol);
      if (roles.has(token) && roles.get(token) !== role) throw new Error('Conflicting R6 target roles');
      roles.set(token, role);
      emit({ date, sourceDate, symbol, kind: 'target', role, status: 'selected' });
    }
    const replaced = q5?.reserve?.replaced;
    if (list(targets).includes(q5?.reserve?.symbol) && list(q5?.ordinarySymbols).includes(replaced)) {
      roles.set(key(date, replaced), 'ordinary');
      emit({ date, sourceDate, symbol: replaced, role: 'ordinary', kind: 'blocked', side: 'buy',
        status: 'blocked', reason: 'replaced-by-qualified-reserve' });
    }
  }
  const formations = new Map(), openings = new Map();
  const construction = plan?.researchFullWeeklyConstruction;
  for (const pair of [state, construction, plan?.researchFullWeeklyPermission,
    ...retained.map(row => row.recordingPlan?.researchFullWeeklyConstruction),
    ...records.map(row => evidencePlan(row)?.researchFullWeeklyConstruction)]) {
    if (!pair) continue;
    for (const f of list(pair.FSeals || [pair.FSeal])) {
      if (!f?.review || !opening(f.openingDate) || formations.get(f.openingDate) === f) continue;
      checkDigest(f, 'fingerprint');
      const prior = formations.get(f.openingDate);
      if (prior && prior.fingerprint !== f.fingerprint) throw new Error('Conflicting R6 formation seals');
      formations.set(f.openingDate, f);
    }
    for (const d of list(pair.DSeals || [pair.DSeal])) {
      if (!opening(d?.openingDate) || openings.get(d.openingDate) === d) continue;
      checkDigest(d, 'fingerprint');
      openings.set(d.openingDate, d);
    }
  }
  for (const [date, f] of formations) {
    const r = f.review;
    if (r.reviewComplete !== false) slate(f.sourceDate, date, r.targetSymbols, r.q5, r.rankRetentionConstruction?.selectedTargetRanks);
  }
  const last = policy?.lastCompletedMembership;
  for (const row of [last, policy]) {
    if (!row?.FSealSHA256 || !list(row.targets).length) continue;
    const date = following(row.sourceDate);
    if (!formations.has(date)) slate(row.sourceDate, date, row.targets,
      !last || last.sourceDate === row.sourceDate ? policy.q5 : null);
  }
  const blocked = new Set();
  function block(date, sourceDate, row, reason, fallback = false) {
    const symbol = row?.symbol, sleeve = sleeveOf(row?.sleeve), side = row?.side === 'sell' ? 'sell' : 'buy';
    const code = reasonCode(reason), token = JSON.stringify([date, symbol, sleeve, side, code]);
    if (fallback && blocked.has(token)) return;
    blocked.add(token);
    emit({ date, sourceDate, symbol, side, sleeve, shares: quantity(row?.shares),
      role: roles.get(key(date, symbol)) || directRole(row), kind: 'blocked', status: 'blocked', reason: code });
  }
  for (const [date, d] of openings) {
    const f = formations.get(date);
    if (!f || (d.FSealSHA256 && d.FSealSHA256 !== f.fingerprint)) throw new Error('Unmatched R6 opening seal');
    for (const symbol of list(d.positiveDIntentTickerBlocks)) {
      if (list(f.review.targetSymbols).includes(symbol)) block(date, f.sourceDate, {symbol}, 'full-weekly-same-d-active-exit');
    }
    for (const row of list(d.sleeves)) if (row?.status === 'KNOWN_INFEASIBLE_OPTIONAL_CAPACITY') {
      for (const symbol of list(f.review.targetSymbols)) block(date, f.sourceDate, {symbol, sleeve:row.sleeve}, 'capacity-infeasible');
    }
  }
  const issued = new Set(), current = [];
  function proposal(p, o, status) {
    if (!opening(p?.date) || !symbolOK(o?.symbol) || !['buy','sell'].includes(o.side) || o.recordingOnly ||
        !sleeveOf(o.sleeve) || !quantity(o.shares) || !o.id || (o.date && o.date !== p.date)) return;
    const { date } = p, { symbol, sleeve, side, shares } = o;
    const sourceDate = session(p.sourceSessionDate) ? p.sourceSessionDate : null;
    const orderId = hash([date, o.id]), kind = o.condition ? 'conditional' : side;
    const token = hash([orderId, kind, symbol, sleeve, shares]);

    if (status === 'projected' && issued.has(token)) return;
    if (['cancelled', 'canceled', 'withdrawn'].includes(o.status) || o.cancelled === true) status = 'cancelled';
    if (status === 'issued') issued.add(token);
    const held = p.openingBooks?.[sleeve]?.positions?.[symbol]?.shares;
    const fraction = side === 'sell' && !o.condition && quantity(held) && shares <= held ? shares / held : null;
    const add = side === 'buy' && (Object.values(p.openingBooks || {}).some(book => book?.positions?.[symbol]?.shares > 0) ||
      list(p.accountActions).some(a => a?.symbol === symbol && a.action === 'Add'));
    const action = side === 'buy' ? add ? 'add' : 'buy' : fraction === 1 ? 'exit' : fraction ? 'reduce' : 'sell';
    const role = side === 'buy' ? roles.get(key(date, symbol)) || directRole(o) : directRole(o);
    const triggerPrice = o.condition && Number.isFinite(o.estimatedPrice) && o.estimatedPrice > 0 ? o.estimatedPrice : null;
    emit({ date, sourceDate, symbol, kind, status, side, role, sleeve, orderId, shares,
      reason:reasonCode(o.reason), action, fraction, triggerPrice });
  }
  // Retained capacities are checks, even without a fill. A repeated review
  // of one unchanged order is still only one instruction.
  const checked = review?.status === 'ready' && opening(review.date) && Array.isArray(review.orders);
  if (checked) {
    const live = { ...plan, date:review.date, sourceSessionDate:review.sourceSessionDate };
    for (const o of review.orders) proposal(live, o, 'issued');
    current.push(...events.values());
  }
  for (const row of retained) if (row.providerVerified === true) {
    for (const cap of list(row.capacities)) if (cap?.order?.side === 'buy' && !cap.order.condition)
      proposal({ date:row.date, sourceSessionDate:row.sourceSessionDate, openingBooks:row.recordingPlan?.openingBooks }, cap.order, 'issued');
  }
  if (checked) for (const change of changedProposals(
    [...events.values()].filter(e => e.kind === 'buy'), current, review.date
  )) events.set(change.id, change);
  // Some current-stop and closing sale instructions have no raw opening
  // order. Preserve the displayed sleeve allocation, never the holding.
  function exits(p, actions, status) {
    for (const a of list(actions)) {
      if (a?.side !== 'sell' || a.conditional) continue;
      for (const leg of list(a.allocationBreakdown)) {
        const reason = leg.reason || a.reason;
        if (list(p.orders).some(o => o.side === 'sell' && !o.condition && o.symbol === a.symbol &&
            o.sleeve === leg.sleeve && o.shares === leg.shares && o.reason === reason)) continue;
        proposal(p, {id:leg.orderId || ['exit', a.symbol, leg.sleeve].join('/'), side:'sell',
          symbol:a.symbol, sleeve:leg.sleeve, shares:leg.shares, reason}, status);
      }
    }
  }
  const decision = view?.executionDecision || view?.decision;
  if (decision?.current && !plan && !checked) {
    const sourceSessionDate = decision.sourceSessionDate;
    exits({date:following(sourceSessionDate), sourceSessionDate}, decision.accountActions, 'projected');
  }
  if (checked) exits({...plan, orders:review.orders, date:review.date, sourceSessionDate:review.sourceSessionDate},
    review.accountActions || plan?.accountActions, 'issued');
  for (const p of [plan, ...records.map(evidencePlan)]) {
    if (!opening(p?.date) || p.recordingOnly) continue;
    if (!checked || p !== plan) exits(p, p.accountActions, 'projected');
    for (const o of list(p.orders)) proposal(p, o, 'projected');
    for (const o of [...list(p.cancelledOrders), ...list(p.canceledOrders)]) proposal(p, o, 'cancelled');
    for (const o of [...list(p.blockedOrders), ...list(p.actionBlockedOrders), ...list(p.cashBlockedOrders)])
      block(p.date, p.sourceSessionDate, o, o?.blockReason || o?.reason);
    for (const o of list(p.entryReviews)) if (!['target-complete','completion-closed','not-in-entry-queue'].includes(o?.reason))
      block(p.date, p.sourceSessionDate, o, o?.reason, true);
    for (const symbol of list(formations.get(p.date)?.review?.targetSymbols || (policy?.sourceDate === p.sourceSessionDate ? policy?.targets : []))) {
      const code = p.accountPolicy?.purchaseBlocks?.[symbol];
      if (code) block(p.date, p.sourceSessionDate, {symbol}, code, true);
    }
  }
  for (const record of records) {
    const date = record.date, p = evidencePlan(record);
    for (const fill of list(record.fills)) {
      if (!fill?.id || !symbolOK(fill.symbol) || !['buy','sell'].includes(fill.side) || !quantity(fill.shares) ||
          !Number.isFinite(fill.price) || fill.price <= 0) throw new Error('Invalid R6 fill evidence');
      const fillId = hash(['fill', fill.id]);
      const fingerprint = hash([date, fill.orderId, fill.side, fill.symbol, fill.shares, fill.price, fill.fee, fill.executedAt]);
      if (fills.has(fillId) && fills.get(fillId) !== fingerprint) throw new Error('Conflicting R6 fill identity');
      fills.set(fillId, fingerprint);
      const o = list(p?.orders).find(o => o.id === fill.orderId && o.side === fill.side && o.symbol === fill.symbol);
      const id = o?.issuedOrderId || fill.orderId;
      emit({ fillId, date, sourceDate:session(p?.sourceSessionDate) ? p.sourceSessionDate : null,
        symbol:fill.symbol, kind:'fill', side:fill.side, status:'recorded', sleeve:sleeveOf(o?.sleeve),
        role:fill.side === 'buy' && o?.fullWeeklyPurchase?.FIntent?.openingDate === date
          ? roles.get(key(date, fill.symbol)) || directRole(o) : directRole(o),
        shares:fill.shares, orderId:id ? hash([date, id]) : null, reason:reasonCode(o?.reason) });
    }
  }
  return [...events.values()].sort((a,b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
}
