import {previousMarketSessionDay} from './marketSession';

const canonical = value => String(value?.symbol || value).replace('-', '.');

export function c1IsolatedMemberHistory(row, session, sourceSymbols) {
  if (row?.reason !== 'current-source-quarantined-unavailable' ||
      row.sourceSessionDate !== session.date || typeof row.issue !== 'string' || !row.issue ||
      !Array.isArray(row.markDates) || sourceSymbols.has(canonical(row)) ||
      ['SPY', 'QQQ'].includes(canonical(row))) return false;
  const prior = previousMarketSessionDay(session.date);
  const marks = row.markDates;
  if (marks.length > 2 || (marks.length && marks[0] !== prior) ||
      (marks.length === 2 && marks[1] !== session.date)) return false;
  const hasClose = (session.prices || []).some(price => canonical(price) === canonical(row));
  // A private holding review can later supply a verified close solely for valuation.
  return !marks.includes(session.date) || hasClose;
}
