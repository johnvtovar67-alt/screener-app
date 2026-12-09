export default function C1PartialMarketReview({review,portfolio,portfolioOnly}) {
  const holdings = portfolio.filter(row => Number(row.shares) > 0 && !['CASH','SWVXX','VMFXX','SPAXX','FDRXX','MMF'].includes(row.symbol));
  return <section className="card" aria-label="Available completed-session checks">
    <h2>{portfolioOnly?'Saved holdings and closing prices':'Market rankings'}</h2>
    <p>{review.evaluatedMembers} stocks had usable ranking data for the {review.sourceSessionDate} close.
      {' '}Price history was unavailable for <b>{review.isolatedSymbols.join(', ')}</b>.</p>
    {portfolioOnly ? <ul>{holdings.map(row=><li key={row.symbol+'-'+row.role}><b>{row.symbol}</b> · {row.shares} saved {Number(row.shares)===1?'share':'shares'} · {Object.hasOwn(review.closes,row.symbol)?'closing price $'+review.closes[row.symbol].toFixed(2):'closing price unavailable'}</li>)}</ul> :
      review.leaders.length>0&&<p>Highest ranked among the stocks reviewed · {review.leaders.join(', ')}</p>}
    <p>Account trade instructions are pending. You can keep using your saved trades and cash.</p>
  </section>;
}
