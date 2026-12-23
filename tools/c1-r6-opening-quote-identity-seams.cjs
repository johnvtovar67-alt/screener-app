'use strict';
const assert=require('node:assert/strict');
const {blob}=require('./c1-account-policy-seams.cjs');
const beforeHash='02910332f8a0951e1480fcacff1c1261b6631fb1';
const afterHash='c553f0173f01e532709e65e541080b9e38dfa326';
const oldHeader="// Explicit share-class aliases; do not rewrite arbitrary security identifiers.\nconst canonicalSymbol=symbol=>({'BF-B':'BF.B','BRK-B':'BRK.B'}[symbol]||symbol);\nconst providerSymbol=symbol=>({'BF.B':'BF-B','BRK.B':'BRK-B'}[symbol]||symbol);\n";
const newHeader="// Explicit share-class aliases; do not rewrite arbitrary security identifiers.\nconst canonicalSymbol=symbol=>({'BF-B':'BF.B','BRK-B':'BRK.B'}[symbol]||symbol);\nconst providerSymbol=symbol=>({'BF.B':'BF-B','BRK.B':'BRK-B'}[symbol]||symbol);\n\n// A batch response may contain the same requested symbol more than once.\n// Map's last-write-wins behavior would hide disagreement in open/current-price\n// fields and could bind a review to whichever row happened to arrive last.\n// Treat duplicate requested identities as an incomplete opening observation.\nexport function indexC1OpeningQuoteRows(rows,symbols){\n if(!Array.isArray(rows)||!Array.isArray(symbols))throw new Error('Complete opening quote rows and symbols required');\n const wanted=new Set(symbols.map(canonicalSymbol)),quotes=new Map();\n for(const row of rows){\n  const symbol=canonicalSymbol(row?.symbol);\n  if(!wanted.has(symbol))continue;\n  if(quotes.has(symbol))throw new Error('Duplicate opening quote for '+symbol);\n  quotes.set(symbol,row);\n }\n return quotes;\n}\n";
const oldInitial="const quoteRows=await quoteBatch(required),quotesAt=Date.now();\n const quotes=new Map(quoteRows.map(row=>[canonicalSymbol(row.symbol),row]));";
const newInitial="const quoteRows=await quoteBatch(required),quotesAt=Date.now();\n const quotes=indexC1OpeningQuoteRows(quoteRows,required);";
const oldExtra="const extra=await quoteBatch(missing);\n   for(const row of extra){const symbol=canonicalSymbol(row.symbol);if(missing.includes(symbol))quotes.set(symbol,row);}";
const newExtra="const extra=await quoteBatch(missing),extraQuotes=indexC1OpeningQuoteRows(extra,missing);\n   for(const [symbol,row]of extraQuotes){if(quotes.has(symbol))throw new Error('Duplicate opening quote for '+symbol);quotes.set(symbol,row);}";
function restore(file,source){
 source=require('./c1-manual-index-fallback-source-seams.cjs').restore(file,source);
 source=require('./c1-fmp-index-source-inverse.cjs').restore(file,source);
 if(file!=='lib/c1AccountOpeningProvider.js'||blob(source)!==afterHash)return source;
 for(const [before,after]of [[oldHeader,newHeader],[oldInitial,newInitial],[oldExtra,newExtra]]){
  assert.equal(source.split(after).length,2,'Unique R6 quote-identity inverse');
  source=source.replace(after,()=>before);
 }
 assert.equal(blob(source),beforeHash,'R6 duplicate-quote guard reverses to exact prior provider source');
 return source;
}
module.exports={restore};
