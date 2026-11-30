"""Pure fixed calendar-formation and nested selection functions; no I/O."""
import bisect
import collections
import datetime as dt
import hashlib
import json
import math
import numpy as np

VARIANTS = ('A', 'B', 'C')
SLOTS = 3


def finite(value):
    return type(value) in (int, float) and math.isfinite(value)


def digest(value):
    return hashlib.sha256(json.dumps(value, sort_keys=True, separators=(',', ':'),
                                    ensure_ascii=False, allow_nan=False).encode()).hexdigest()


def formation_bounds(source_date, dates):
    day = dt.date.fromisoformat(source_date)
    if day.isoformat() != source_date or source_date not in dates:
        raise ValueError('Genuine exact source date required')
    month = day.year * 12 + day.month - 1
    year, zero_month = divmod(month - 11, 12)
    first = dt.date(year, zero_month + 1, 1).isoformat()
    stop = day.replace(day=1).isoformat()
    start, end = bisect.bisect_left(dates, first), bisect.bisect_left(dates, stop)
    return {'sourceDate': source_date, 'month': source_date[:7],
            'calendarFrom': first, 'calendarStopExclusive': stop,
            'startIndex': start, 'endExclusive': end, 'priorIndex': start - 1,
            'expectedObservations': end - start,
            'firstFormationDate': dates[start] if start < end else None,
            'lastFormationDate': dates[end - 1] if start < end else None,
            'priorDate': dates[start - 1] if start > 0 else None}


def formation_facts(symbol, bounds, close, qualified, dates, symbol_index):
    base = {'symbol': symbol, 'month': bounds['month'], 'available': False,
            'formationReturn': None, 'rSquared': None, 'reason': None,
            'bounds': bounds, 'observedCount': 0, 'qualifiedCount': 0,
            'priorClose': None, 'lastFormationClose': None,
            'coordinate': 'EXACT_C1_PREPARED_COMPILER_ADJUSTED_CLOSE',
            'priceLevelsNotLogarithms': True, 'sourceOrdinalsNotCompressed': True}
    def unknown(reason):
        return {**base, 'reason': reason}
    if symbol not in symbol_index:
        return unknown('symbol-outside-qualified-formation-panel')
    a, b, prior = bounds['startIndex'], bounds['endExclusive'], bounds['priorIndex']
    if prior < 0 or a >= b or b > len(dates):
        return unknown('formation-endpoints-or-prior-close-unavailable')
    if b - a < 200:
        return unknown('fewer-than-200-formation-observations')
    row = symbol_index[symbol]
    prices = np.asarray(close[row, a:b], dtype=np.float64)
    flags = np.asarray(qualified[row, a:b], dtype=bool)
    good = flags & np.isfinite(prices) & (prices > 0)
    base['observedCount'] = int((np.isfinite(prices) & (prices > 0)).sum())
    base['qualifiedCount'] = int(good.sum())
    if len(prices) != b - a or not good.all():
        return unknown('formation-session-missing-invalid-or-unqualified')
    prior_price = float(close[row, prior])
    if not qualified[row, prior] or not math.isfinite(prior_price) or prior_price <= 0:
        return unknown('immediately-preformation-close-unqualified')
    # The input axis is the independently qualified original exchange calendar.
    # Keep its original ordinal positions; never compress missing observations.
    x = np.arange(a, b, dtype=np.float64)
    dx, dy = x - np.mean(x), prices - np.mean(prices)
    with np.errstate(over='ignore', invalid='ignore', divide='ignore'):
        xx, yy, xy = float(np.dot(dx, dx)), float(np.dot(dy, dy)), float(np.dot(dx, dy))
        raw_r2 = xy * xy / (xx * yy) if xx > 0 and yy > 0 else None
        pret = float(prices[-1] / prior_price - 1)
    if raw_r2 is None or not all(math.isfinite(v) for v in (xx, yy, xy, raw_r2, pret)):
        return unknown('constant-degenerate-or-nonfinite-price-level-regression')
    if raw_r2 < -1e-12 or raw_r2 > 1 + 1e-12:
        return unknown('price-level-rSquared-outside-roundoff-bounds')
    # Only representational roundoff at the mathematical [0,1] boundary.
    r2 = min(1., max(0., raw_r2))
    return {**base, 'available': True, 'formationReturn': pret, 'rSquared': r2,
            'priorClose': prior_price, 'lastFormationClose': float(prices[-1]), 'reason': None}


def build_nested_selection(original, facts, eligible_symbols):
    intended, rows = original['intendedSymbols'], original['rows']
    if (len(set(intended)) != len(intended) or len(rows) != len(intended)
            or set(row['symbol'] for row in rows) != set(intended)):
        raise ValueError('Full accepted public intended-row identity required')
    if not isinstance(eligible_symbols, (set, frozenset)):
        raise ValueError('Exact separately accepted common purchase domain required')
    peers, copied, unknowns = [], [], collections.Counter()
    h60_pass, evaluated_h60_unknown = 0, 0
    for row in rows:
        name, h60, momentum = row['symbol'], row['H60'], row['originalMomentum']
        if h60.get('allowed') is True:
            if (h60.get('available') is not True or row['sourceEvaluated'] is not True
                    or row['sourceSignalField'] not in ('signals', 'positionSignals')):
                raise ValueError('Original public H60 source permission required')
            h60_pass += 1
            f = facts.get(name)
            if f is None:
                raise ValueError('Every original H60 name needs explicit formation evidence')
            source = dt.date.fromisoformat(original['date'])
            ordinal_month = source.year * 12 + source.month - 1
            first_year, first_zero_month = divmod(ordinal_month - 11, 12)
            expected_first = dt.date(first_year, first_zero_month + 1, 1).isoformat()
            expected_stop = source.replace(day=1).isoformat()
            bounds = f.get('bounds', {})
            if (f.get('symbol') != name or f.get('month') != original['date'][:7]
                    or bounds.get('month') != original['date'][:7]
                    or bounds.get('calendarFrom') != expected_first
                    or bounds.get('calendarStopExclusive') != expected_stop
                    or not isinstance(bounds.get('sourceDate'), str)
                    or bounds['sourceDate'][:7] != original['date'][:7]
                    or bounds['sourceDate'] > original['date']):
                raise ValueError('Same-symbol/month and past-only exact formation bounds required')
            if f['available']:
                if (not finite(f['formationReturn']) or not finite(f['rSquared'])
                        or not 0 <= f['rSquared'] <= 1):
                    raise ValueError('Known exact formation scalars required')
                peers.append(name)
            else:
                if f['formationReturn'] is not None or f['rSquared'] is not None or not f['reason']:
                    raise ValueError('Unknown formation facts must stay null and explained')
                unknowns[f['reason']] += 1
        else:
            f = None
            if row['sourceEvaluated'] is True and h60.get('available') is not True:
                evaluated_h60_unknown += 1
        if momentum['available']:
            if not finite(momentum['value']) or not 0 <= momentum['value'] <= 100:
                raise ValueError('Original stored MOM percentile required')
        copied.append({'symbol': name, 'sourceEvaluated': row['sourceEvaluated'],
                       'sourceSignalField': row['sourceSignalField'], 'H60Allowed': h60.get('allowed') is True,
                       'originalMomentum': momentum, 'formation': f,
                       'researchPurchaseEligible': name in eligible_symbols})
    by_name = {row['symbol']: row for row in copied}
    strength = sorted(peers, key=lambda s: (-facts[s]['formationReturn'], s))
    top_return = strength[:math.ceil(len(strength) / 5)]
    winners = [s for s in top_return if facts[s]['formationReturn'] > 0]
    clarity = sorted(winners, key=lambda s: (-facts[s]['rSquared'], s))
    clear_winners = clarity[:math.ceil(len(clarity) / 5)]
    def select(names):
        names = [s for s in names if s in eligible_symbols and by_name[s]['originalMomentum']['available']]
        return sorted(names, key=lambda s: (-by_name[s]['originalMomentum']['value'], s))[:SLOTS]
    selections = {'A': select(peers), 'B': select(winners), 'C': select(clear_winners)}
    known_empty = not peers and not h60_pass and not evaluated_h60_unknown
    available = bool(peers) or known_empty
    comparison_reason = None if available else 'no-known-public-formation-peer-evidence'
    eligible_peers = [s for s in peers if s in eligible_symbols]
    if available and eligible_peers and not any(by_name[s]['originalMomentum']['available'] for s in eligible_peers):
        available = False
        comparison_reason = 'all-eligible-original-MOM-evidence-unavailable'
    variant_availability = {}
    for variant, names in (('A', peers), ('B', winners), ('C', clear_winners)):
        eligible = [s for s in names if s in eligible_symbols]
        mom_known = [s for s in eligible if by_name[s]['originalMomentum']['available']]
        reason = comparison_reason
        if reason is None and eligible and not mom_known:
            reason = 'all-eligible-' + variant + '-original-MOM-evidence-unavailable'
        variant_availability[variant] = {'available': reason is None, 'reason': reason,
                                         'eligibleBeforeMOM': len(eligible), 'observedMOM': len(mom_known),
                                         'knownEmptyIntersection': available and not eligible}
    body = {'contract': 'sealed-public-H60-year-strength-clarity-selection-cohort-v1',
            'date': original['date'], 'decisionAt': original['decisionAt'],
            'sourceDomainSHA256': original['sourceDomainSHA256'],
            'originalCohortSHA256': original['cohortSHA256'], 'sourceMonthly': original['sourceMonthly'],
            'intendedSymbols': intended, 'rows': copied, 'publicFormationPeers': sorted(peers),
            'returnRankOrder': strength, 'topReturnQuintile': top_return,
            'positiveYearWinners': winners, 'clarityRankOrderWithinPositiveWinners': clarity,
            'topClarityQuintileWithinPositiveWinners': clear_winners,
            'selections': selections, 'cashSlots': {v: SLOTS - len(selections[v]) for v in VARIANTS},
            'variantAvailability': variant_availability,
            'comparisonAvailable': available, 'knownEmptyPublicQualifiedSet': known_empty,
            'comparisonUnavailableReason': comparison_reason,
            'counts': {'publicH60Allowed': h60_pass, 'publicFormationPeers': len(peers),
                       'formationUnknowns': dict(unknowns), 'evaluatedH60Unknowns': evaluated_h60_unknown,
                       'formationPeersWithoutMOM': sum(not by_name[s]['originalMomentum']['available'] for s in peers)},
            'quintilePeersComputedBeforeMOMAndResearchPurchaseMask': True,
            'originalMOMCopiedWithoutReranking': True,
            'membershipUsesFutureLabels': False}
    return {**body, 'cohortSHA256': digest(body)}


def verify_selection_cohort(cohort):
    body = {k: v for k, v in cohort.items() if k != 'cohortSHA256'}
    if (cohort.get('contract') != 'sealed-public-H60-year-strength-clarity-selection-cohort-v1'
            or cohort.get('cohortSHA256') != digest(body) or cohort.get('membershipUsesFutureLabels') is not False):
        raise ValueError('Sealed fixed selection cohort changed')
