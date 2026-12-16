// Test-only transport to the exact bd4fe67 sources. No behavioral test or
// application code is loaded through this inverse. All inputs are UTF-8.
'use strict';
const assert = require('node:assert/strict');
const {createHash} = require('node:crypto');
const sha = source => createHash('sha256').update(source).digest('hex');

// The explicit edit contexts below must occur once in each direction.
const changes = {
  "lib/c1AccountDecision.js": {
    "beforeSHA256": "28c47bc87d084d0fdd25c44a69399d3a21e05cc9591f9c145e356f2c05197e68",
    "afterSHA256": "0c807470d222fdeb2936c32f929b750464a5c190c7b23d872cb16c66578b6fec",
    "edits": [
      {
        "before": " 'recent-momentum-deterioration':'Recent 1-, 3- and 5-session deterioration with MACD confirmation persisted for three completed sessions. Exit at the next regular-session open.',\n 'recent-momentum-profit-protection':'Latched profit protection confirmed recent deterioration or meaningful verified peak-gain giveback for two completed sessions. Exit at the next regular-session open.',\n",
        "after": " 'recent-momentum-deterioration':'Recent 1-, 3- and 5-session deterioration with MACD confirmation persisted for three completed sessions. Exit at the next regular-session open.',\n 'r6-trend-invalidation':'Two consecutive held closes were below the 20-session average and trailed SPY over 20 sessions. Exit the remaining Swing shares at the next verified opening.',\n 'recent-momentum-profit-protection':'Latched profit protection confirmed recent deterioration or meaningful verified peak-gain giveback for two completed sessions. Exit at the next regular-session open.',\n"
      }
    ]
  },
  "lib/c1LiveInput.js": {
    "beforeSHA256": "3470fc464ffd40f57dab2bf24b154f6095d05af5a9dabfb1493f76ceb15b8cc1",
    "afterSHA256": "f5c498c09bc76f3f7be5391ae5c7e5b4ccf4632a33dfcbe96515f1d524bf11fc",
    "edits": [
      {
        "before": "import { compactReplaySession } from './replayDatasetCompaction';\nimport { isUsMarketSessionDay, latestCompletedMarketSessionDay } from './marketSession';\nimport {c1FullUniverseSelectionApplies} from './c1QualifiedSelection';\n",
        "after": "import { compactReplaySession } from './replayDatasetCompaction';\nimport { isUsMarketSessionDay, latestCompletedMarketSessionDay, previousMarketSessionDay } from './marketSession';\nimport { r6TrendFirstClose } from './c1R6TrendPolicy';\nimport {c1FullUniverseSelectionApplies} from './c1QualifiedSelection';\n"
      },
      {
        "before": "  const session = compactReplaySession(compiled.sessions[0]);\n  // Preserve the original compiler's causal return witnesses before the old\n",
        "after": "  const session = compactReplaySession(compiled.sessions[0]);\n  // Preserve only the compiler's adjusted observations on fresh S&P captures.\n  // The preceding close warms the first purchase review. Never splice daily\n  // prices from different adjustment vintages into a new moving average.\n  const firstClose = universe === 'sp500' ? r6TrendFirstClose() : null;\n  if (firstClose && sessionDate >= previousMarketSessionDay(firstClose)) {\n    for (const field of ['signals', 'positionSignals']) {\n      const timings = new Map((compiled.sessions[0][field] || []).map(row => [row.symbol, row.entryTiming]));\n      for (const row of session[field]) {\n        const timing = timings.get(row.symbol);\n        if (!timing || !row.entryTiming) continue;\n        for (const key of ['sma20', 'stockReturn20', 'spyReturn20']) {\n          if (Number.isFinite(timing[key])) row.entryTiming[key] = timing[key];\n        }\n      }\n    }\n  }\n  // Preserve the original compiler's causal return witnesses before the old\n"
      }
    ]
  },
  "lib/c1PositionPresentation.js": {
    "beforeSHA256": "29018385e2da8827bc7368f63809d96aa8f6e85492aa3e53301085e7b79c5112",
    "afterSHA256": "69aefeadb6686496fa1cc3e7f08f27d15dacd8b5d3731d5856fa09efd7cf46ef",
    "edits": [
      {
        "before": " 'recent-momentum-deterioration':'Recent momentum exit confirmed.',\n 'recent-momentum-profit-protection':'Profit-protection exit confirmed.',\n",
        "after": " 'recent-momentum-deterioration':'Recent momentum exit confirmed.',\n 'r6-trend-invalidation':'Two consecutive held closes were below the 20-session average and trailed SPY over 20 sessions. Exit the remaining Swing shares at the next verified opening.',\n 'recent-momentum-profit-protection':'Profit-protection exit confirmed.',\n"
      },
      {
        "before": "  const reason=pendingExits[0].reason;\n  const label=['recent-momentum-profit-protection','profit-rank-deterioration'].includes(reason)?'SELL — PROFIT PROTECTION':\n   ['recent-momentum-deterioration','rank-deterioration','early-rank-deterioration'].includes(reason)?'SELL — MOMENTUM EXIT':'SELL';\n",
        "after": "  const reason=pendingExits[0].reason;\n  const label=reason==='r6-trend-invalidation'?'SELL — TREND EXIT':['recent-momentum-profit-protection','profit-rank-deterioration'].includes(reason)?'SELL — PROFIT PROTECTION':\n   ['recent-momentum-deterioration','rank-deterioration','early-rank-deterioration'].includes(reason)?'SELL — MOMENTUM EXIT':'SELL';\n"
      }
    ]
  },
  "lib/c1R6ActualFillReplay.js": {
    "beforeSHA256": "2e0b2bda60caa50fff3ab7e52d9523e1f55f74082567542f81a5e2db770e6d3d",
    "afterSHA256": "c1456683a68a0df05af4ba75101dd8d6fa27290e2d781d1dd6d1305b3b316fb9",
    "edits": [
      {
        "before": "const rankSaleReasons=new Set(['rank-deterioration','early-rank-deterioration','profit-rank-deterioration',\n  'recent-momentum-deterioration','recent-momentum-profit-protection']);\nconst reconciledRankFills=new WeakSet(),reconciledIdentity=new WeakMap();\n",
        "after": "const rankSaleReasons=new Set(['rank-deterioration','early-rank-deterioration','profit-rank-deterioration',\n  'recent-momentum-deterioration','recent-momentum-profit-protection','r6-trend-invalidation']);\nconst reconciledRankFills=new WeakSet(),reconciledIdentity=new WeakMap();\n"
      },
      {
        "before": "  }else{\n   const oldZero=['delisting-outcome','universe-removal-zero-recovery','universe-removal'],oldOne=['recent-momentum-profit-protection','relative-strength-break','trend-relative-break','bounded-review-expiry','exit','reduce','trim'],stops=['initial-stop','invalidation-stop','ratcheted-stop','profit-trailing-stop'];\n   const expectedPhase=order.side==='buy'?3:oldZero.includes(order.reason)?0:oldOne.includes(order.reason)?1:order.reason==='portfolio-drawdown-stop'?2:stops.includes(order.reason)?order.phase===1&&!order.condition?1:4:null;\n",
        "after": "  }else{\n   const oldZero=['delisting-outcome','universe-removal-zero-recovery','universe-removal'],oldOne=['recent-momentum-profit-protection','r6-trend-invalidation','relative-strength-break','trend-relative-break','bounded-review-expiry','exit','reduce','trim'],stops=['initial-stop','invalidation-stop','ratcheted-stop','profit-trailing-stop'];\n   const expectedPhase=order.side==='buy'?3:oldZero.includes(order.reason)?0:oldOne.includes(order.reason)?1:order.reason==='portfolio-drawdown-stop'?2:stops.includes(order.reason)?order.phase===1&&!order.condition?1:4:null;\n"
      }
    ]
  },
  "lib/c1R6PaperEvents.js": {
    "beforeSHA256": "d44a06ca2afc8f6744f9a8cb870425aad1c82125787f8a9dd85704bd210fa32c",
    "afterSHA256": "6a52ece290043bc8bf93e5f2ce11abd39717711d1db2fea88c7c1af45ac8add7",
    "edits": [
      {
        "before": " if(['delisting-outcome','universe-removal-zero-recovery','universe-removal'].includes(trade.reason))return 0;\n if(['rank-deterioration','early-rank-deterioration','profit-rank-deterioration','recent-momentum-deterioration','recent-momentum-profit-protection','relative-strength-break','trend-relative-break','time-stop','bounded-review-expiry','exit','reduce','trim'].includes(trade.reason))return 1;\n if(trade.reason==='portfolio-drawdown-stop')return 2;\n",
        "after": " if(['delisting-outcome','universe-removal-zero-recovery','universe-removal'].includes(trade.reason))return 0;\n if(['rank-deterioration','early-rank-deterioration','profit-rank-deterioration','recent-momentum-deterioration','recent-momentum-profit-protection','r6-trend-invalidation','relative-strength-break','trend-relative-break','time-stop','bounded-review-expiry','exit','reduce','trim'].includes(trade.reason))return 1;\n if(trade.reason==='portfolio-drawdown-stop')return 2;\n"
      }
    ]
  },
  "lib/c1R6StockMomentumExit.js": {
    "beforeSHA256": "22cbb15eaae1639fbf9684142261c0606ebec807516aec20f696d7e879a16ec4",
    "afterSHA256": "63d8289e9859a3d65c90099ca3eb690a5471c048b74ca5d2339b75c9572a4680",
    "edits": [
      {
        "before": "import {resolveC1AccountActions} from './c1AccountActions';\nimport {C1_FROZEN_OPTIONS} from './c1FrozenOptions';\n",
        "after": "import {resolveC1AccountActions} from './c1AccountActions';\nimport {C1_R6_REFERENCE_COST} from './c1WeeklyPolicy';\nimport {C1_FROZEN_OPTIONS} from './c1FrozenOptions';\n"
      },
      {
        "before": " }\n return output;\n}\n",
        "after": " }\n const trend=currentC1WeeklyContext()?.trend;\n return trend?trend.held(output,accountPolicy,sourceSessionDate):output;\n}\n"
      },
      {
        "before": "  const matches=next.filter(order=>order.symbol===symbol&&order.sleeve===sleeve&&order.side==='sell'&&!order.condition);\n  const existing=matches.find(order=>protective(order.reason))||matches.find(order=>reasons.has(order.reason))||matches[0];\n  const quote=prices instanceof Map?prices.get(symbol):prices?.[symbol],raw=typeof quote==='number'?quote:quote?.open;\n",
        "after": "  const matches=next.filter(order=>order.symbol===symbol&&order.sleeve===sleeve&&order.side==='sell'&&!order.condition);\n  const existing=matches.find(order=>protective(order.reason))||matches.find(order=>reasons.has(order.reason))||(reviews[symbol].exitReason==='r6-trend-invalidation'?null:matches[0]);\n  const quote=prices instanceof Map?prices.get(symbol):prices?.[symbol],raw=typeof quote==='number'?quote:quote?.open;\n"
      },
      {
        "before": "   {id:`${sleeve}:${date}:stock-momentum-exit:${symbol}`,sleeve,date,symbol,side:'sell',shares:held.shares,\n    ...(!recordingOnly?{estimatedPrice:raw*(1-C1_FROZEN_OPTIONS[sleeve].slippageBps/10000)}:{recordingOnly:true}),reason:review.exitReason,phase:1,sequence:-1,executable:false,stockMomentumExit:proof};\n  for(const match of matches)next.splice(next.indexOf(match),1);\n",
        "after": "   {id:`${sleeve}:${date}:stock-momentum-exit:${symbol}`,sleeve,date,symbol,side:'sell',shares:held.shares,\n    ...(!recordingOnly?{estimatedPrice:raw*(1-(review.exitReason==='r6-trend-invalidation'?C1_R6_REFERENCE_COST.slippageBpsPerSide:C1_FROZEN_OPTIONS[sleeve].slippageBps)/10000)}:{recordingOnly:true}),reason:review.exitReason,phase:1,sequence:-1,executable:false,stockMomentumExit:proof};\n  for(const match of matches)next.splice(next.indexOf(match),1);\n"
      }
    ]
  },
  "lib/c1WeeklyAccountBoundary.js": {
    "beforeSHA256": "1d979e0e0777f789d1c1fc8a14ae3f99a4187f0a51ac265f0e206e9139c4126e",
    "afterSHA256": "a2e21ddaf15d8156d5bef235e3318ff26d315630ac3c2955509e16f7c5c64070",
    "edits": [
      {
        "before": "  if(decision.activeExitSymbols?.includes(symbol))return 'An actual active stock/protective exit prevents a conflicting Buy/Add today.';\n  // A failed weekly permission can leave only generic allocation limits in\n",
        "after": "  if(decision.activeExitSymbols?.includes(symbol))return 'An actual active stock/protective exit prevents a conflicting Buy/Add today.';\n  const trendBlock=selected&&latestF?.sourceDate===source&&context.trend?.block(symbol,source);\n  if(trendBlock==='r6-trend-invalidation')return 'Two closes below the 20-session average with weaker 20-session returns than SPY. No purchase or increase at this review.';\n  if(trendBlock==='r6-trend-unverified')return 'The two completed trend observations could not be verified. No purchase or increase at this review.';\n  // A failed weekly permission can leave only generic allocation limits in\n"
      }
    ]
  },
  "lib/c1WeeklyEngine.js": {
    "beforeSHA256": "d38951a803da3bba80eada03e9d3e207a2ccd1d7f5f97fc49ff793a39f1c29de",
    "afterSHA256": "c10f98c2f067d86e90598d9c921550f9b001baf4a93af9179954a5f0eead83f6",
    "edits": [
      {
        "before": "import {createOpeningReplacementReview} from './c1OpeningReplacement';\nimport {AsyncLocalStorage} from 'node:async_hooks';\n",
        "after": "import {createOpeningReplacementReview} from './c1OpeningReplacement';\nimport {createR6TrendReview} from './c1R6TrendReview';\nimport {AsyncLocalStorage} from 'node:async_hooks';\n"
      },
      {
        "before": " const views=sourceViews(book,firstSelectionSource,firstAdmission),state=account.weeklyState||{},activation=account.weeklyPolicy;\n const context=registerC1WeeklyContext({account,book,now,activation,completedSourceDate:book.model.sessions.at(-1).date,consumers:{},\n  invalidatedFSources:new Set(),unavailableFSources:new Set(),\n",
        "after": " const views=sourceViews(book,firstSelectionSource,firstAdmission),state=account.weeklyState||{},activation=account.weeklyPolicy;\n const trend=createR6TrendReview(book.model.sessions);\n const context=registerC1WeeklyContext({account,book,now,activation,trend,completedSourceDate:book.model.sessions.at(-1).date,consumers:{},\n  invalidatedFSources:new Set(),unavailableFSources:new Set(),\n"
      },
      {
        "before": " };\n context.permission=input=>researchFullWeeklyReviewPermission(input);\n // A protective sale can be recorded before the first verified opening.\n",
        "after": " };\n context.permission=input=>{\n  const permission=researchFullWeeklyReviewPermission(input);\n  return trend?trend.permit(permission):permission;\n };\n // A protective sale can be recorded before the first verified opening.\n"
      },
      {
        "before": "  // Its old ordinary signal is not reinstated as a current exit instruction.\n  for(const fill of activity?.date===input.opening.date?activity.fills:[])if(fill.side==='sell'&&activity.plan.orders.some(order=>order.id===fill.orderId&&!order.condition&&!order.fullWeeklySale))p.blocks[fill.symbol]='account-active-exit';\n  if(firstOutstanding?.length)for(const symbol of researchFullWeeklyGetFSeal(input.baseline.date)?.review.targetSymbols||[])p.blocks[symbol]='full-weekly-confirmed-R1-exits-pending';\n",
        "after": "  // Its old ordinary signal is not reinstated as a current exit instruction.\n  for(const fill of activity?.date===input.opening.date?activity.fills:[])if(fill.side==='sell'&&(trend?.version(input.opening.date)||activity.plan.orders.some(order=>order.id===fill.orderId&&!order.condition&&!order.fullWeeklySale)))p.blocks[fill.symbol]='account-active-exit';\n  if(firstOutstanding?.length)for(const symbol of researchFullWeeklyGetFSeal(input.baseline.date)?.review.targetSymbols||[])p.blocks[symbol]='full-weekly-confirmed-R1-exits-pending';\n"
      },
      {
        "before": " context.captureProjection=(plan,input)=>{\n  const construction=researchFullWeeklySealProjection({plan,sourceDate:input.baseline.date,openingDate:input.opening.date});\n",
        "after": " context.captureProjection=(plan,input)=>{\n  trend?.verify(plan.orders,input.baseline.date);\n  const construction=researchFullWeeklySealProjection({plan,sourceDate:input.baseline.date,openingDate:input.opening.date});\n"
      },
      {
        "before": " context.discretionAllowed=date=>{const source=previousMarketSessionDay(date);return !context.invalidatedFSources.has(source)&&(!firstAdmission||source!==firstAdmission.sourceDate||context.firstFCompletionConfirmed());};\n context.decoratePolicy=policy=>{const identity=policy.identity+':'+C1_R6_ENGINE+':'+hash(activation);return {...policy,identity,decisionId:identity,weeklyEngine:C1_R6_ENGINE,weeklyActivation:copy(activation)};};\n context.assertFirstPublication=view=>{\n",
        "after": " context.discretionAllowed=date=>{const source=previousMarketSessionDay(date);return !context.invalidatedFSources.has(source)&&(!firstAdmission||source!==firstAdmission.sourceDate||context.firstFCompletionConfirmed());};\n context.decoratePolicy=policy=>{\n  const revision=trend?.version(policy.date);\n  const identity=policy.identity+':'+C1_R6_ENGINE+':'+hash(revision?{activation,revision}:activation);\n  return {...policy,identity,decisionId:identity,weeklyEngine:C1_R6_ENGINE,weeklyActivation:copy(activation)};};\n context.assertFirstPublication=view=>{\n"
      }
    ]
  },
  "tools/generate-c1-r6-native.cjs": {
    "beforeSHA256": "b9502b8fdd545e0418d237802d95ec83ca184b99634fa9a2f229874eb8946312",
    "afterSHA256": "3ca272083fe7fa7c678cfd82f348561682ce79468c0552836454fae5ecc74e5e",
    "edits": [
      {
        "before": " }\n if(file.endsWith('/c1StockMomentumExit.js')){\n  once(\"const reasons=new Set(['recent-momentum-profit-protection']);\",\"const reasons=new Set(['recent-momentum-deterioration','recent-momentum-profit-protection','rank-deterioration','early-rank-deterioration','profit-rank-deterioration']);\");\n",
        "after": " }\n if(file.endsWith('/c1PaperEvents.js')){\n  once(\"'recent-momentum-profit-protection','relative-strength-break'\",\"'recent-momentum-profit-protection','r6-trend-invalidation','relative-strength-break'\");\n }\n if(file.endsWith('/c1StockMomentumExit.js')){\n  once(\"import {C1_FROZEN_OPTIONS}\", \"import {C1_R6_REFERENCE_COST} from './c1WeeklyPolicy';\\nimport {C1_FROZEN_OPTIONS}\");\n  once(\"raw*(1-C1_FROZEN_OPTIONS[sleeve].slippageBps/10000)\",\"raw*(1-(review.exitReason==='r6-trend-invalidation'?C1_R6_REFERENCE_COST.slippageBpsPerSide:C1_FROZEN_OPTIONS[sleeve].slippageBps)/10000)\");\n  once(' return output;', ' const trend=currentC1WeeklyContext()?.trend;\\n return trend?trend.held(output,accountPolicy,sourceSessionDate):output;');\n  // Never expand a partial weekly trim under its original quantity proof.\n  // A whole-stock trend liquidation carries its own episode and identity.\n  once(\"||matches[0];\",\"||(reviews[symbol].exitReason==='r6-trend-invalidation'?null:matches[0]);\");\n  once(\"const reasons=new Set(['recent-momentum-profit-protection']);\",\"const reasons=new Set(['recent-momentum-deterioration','recent-momentum-profit-protection','rank-deterioration','early-rank-deterioration','profit-rank-deterioration']);\");\n"
      },
      {
        "before": " if(file.endsWith('/c1ActualFillReplay.js')){\n  const importLine=\"import {createHash as weeklyPhaseCreateHash} from 'node:crypto';\",at=text.indexOf(importLine);assert(at>0);\n",
        "after": " if(file.endsWith('/c1ActualFillReplay.js')){\n  once(\"'recent-momentum-deterioration','recent-momentum-profit-protection']);\",\"'recent-momentum-deterioration','recent-momentum-profit-protection','r6-trend-invalidation']);\");\n  once(\"oldOne=['recent-momentum-profit-protection',\",\"oldOne=['recent-momentum-profit-protection','r6-trend-invalidation',\");\n  const importLine=\"import {createHash as weeklyPhaseCreateHash} from 'node:crypto';\",at=text.indexOf(importLine);assert(at>0);\n"
      }
    ]
  }
};

function translate(file, source, reverse) {
  if (!Object.hasOwn(changes, file)) return source;
  const {beforeSHA256, afterSHA256, edits} = changes[file];
  if (sha(source) !== (reverse ? afterSHA256 : beforeSHA256)) return source;
  for (const edit of reverse ? edits.slice().reverse() : edits) {
    const from = reverse ? edit.after : edit.before;
    const to = reverse ? edit.before : edit.after;
    assert(from && to && from !== to, file);
    assert.equal(source.split(from).length, 2, 'Unique exact source edit required for '+file);
    source = source.replace(from, () => to);
  }
  assert.equal(sha(source), reverse ? beforeSHA256 : afterSHA256, file);
  return source;
}
const restore = (file, source) => translate(file, source, true);
const forward = (file, source) => translate(file, source, false);
module.exports = {restore, forward, files:Object.keys(changes)};
