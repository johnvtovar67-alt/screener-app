import {portfolioHoldings} from '../lib/c1AccountPortfolio';
import {c1AccountDifferences} from '../lib/c1AccountDifferences';
import {verifyC1Quote} from '../lib/c1QuoteVerification';

const money = value => value.toLocaleString('en-US',{style:'currency',currency:'USD'});

export default function C1PartialMarketReview({review,portfolio,portfolioOnly,quoteRows=[]}) {
  const holdings = portfolioHoldings(portfolio).filter(row => Number(row.shares) > 0);
  const recorded = review.recordedStops?.holdings || [];
  const differences = new Set(c1AccountDifferences({positions:recorded},portfolio).map(row => row.symbol));
  return <section className="card" aria-label="Available completed-session checks">
    <h2>{portfolioOnly?'Saved holdings and closing prices':'Market rankings'}</h2>
    <p>{review.evaluatedMembers} stocks had usable ranking data for the {review.sourceSessionDate} close.
      {review.isolatedSymbols.length>0&&<> Price history was unavailable for <b>{review.isolatedSymbols.join(', ')}</b>.</>}</p>
    {portfolioOnly ? <>
      {review.cashObservation && <p>Last Schwab cash balance you entered <b>{money(review.cashObservation.balance)}</b> · {new Date(review.cashObservation.observedAt).toLocaleString()}</p>}
      <ul>{holdings.map(row => {
        const stock = quoteRows.find(item => item.symbol===row.symbol && item.role===row.role);
        const quote = verifyC1Quote(stock,new Date());
        const close = review.closes[row.symbol];
        const position = row.role==='Swing' && !differences.has(row.symbol) && recorded.find(item => item.symbol===row.symbol);
        const mark = quote.verifiedRegularSession ? quote.price : close;
        return <li key={row.symbol+'-'+row.role}>
          <b>{row.symbol}</b> · {row.shares} saved {Number(row.shares)===1?'share':'shares'} · {Number.isFinite(close)?'closing price '+money(close):'closing price unavailable'}
          {quote.verifiedRegularSession && <div>Verified quote {money(quote.price)} at {new Date(quote.quoteAt).toLocaleTimeString()}</div>}
          {Number.isFinite(mark) && Number(row.avgCost)>0 && <div>Gain / loss at {quote.verifiedRegularSession?'that quote':'the close'} {money((mark-Number(row.avgCost))*Number(row.shares))}</div>}
          {position ? <div>Recorded {position.levels.length===1?'stop':'stops'} on {review.recordedStops.sourceSessionDate} · {position.levels.map(money).join(', ')}
            {quote.verifiedRegularSession && (position.levels.some(level => quote.price<=level)?' · Quote at or below a recorded stop.':' · Quote above all recorded stops.')}</div> :
            row.role==='Swing' && <div>Stop levels for this holding are awaiting verification.</div>}
        </li>;
      })}</ul>
    </> :
      review.leaders.length>0&&<p>Highest ranked among the stocks reviewed · {review.leaders.join(', ')}</p>}
    <p>Account trade instructions are pending. You can keep using your saved trades and cash.</p>
  </section>;
}
