// "What the sportsbooks say" on the game page, Market lens only: the books' consensus and each book's price for the winner, the spread, the
// total and each half, every chance named as the market's. Our own number sits beside the winner only (the page's win_probability, the game model's, which is
// not checked against results); the spread, the total and the halves have no number of ours, and the section says so once. Exchanges and prediction markets are not here.
import { api } from "../api";
import { Q } from "../questions";
import { InfoGlyph, Pop } from "../ui/Pop";
import { useMode } from "../prefs";
import { Explain } from "../components";
import { MISSING, percent, priceText } from "../format";
import { stampShort } from "../time";
import { consensusLead, evidenceLine, MARKET_BETTER_SENTENCE, MARKET_EVIDENCE, MARKET_EVIDENCE_METHOD, MARKET_EVIDENCE_PLAIN, consensusSentence, ofPeriod, PERIODS, sideWithPoint, type Names } from "../teamMarkets";
import type { MarketBook, MarketSection, MarketsView, Team, WinProbability } from "../types";
import { useLoad } from "../useLoad";

function BookRow(props: { b: MarketBook; s: MarketSection; names: Names }) {
  const { b, s, names } = props;
  return (
    <li class="mk-book">
      <span class="mk-book-name">{b.label}</span>
      <span class="mk-book-sides">
        {b.sides.map((x) => (
          <span class="mk-cell num" key={x.side} aria-label={x.p === null ? undefined : `${sideWithPoint(s.kind, x.side, x.point, names)}, price ${priceText(x.price_american)}, the market's price implies ${percent(x.p)}`}>
            <b>{sideWithPoint(s.kind, x.side, x.point, names)}</b> {priceText(x.price_american)}
            {x.p === null ? "" : ` → ${percent(x.p)}`}
          </span>
        ))}
      </span>
      <span class="mk-when muted small num">{b.snapshot_utc === null ? MISSING : stampShort(b.snapshot_utc)}</span>
    </li>
  );
}

/** The evidence behind "the market's price was the better forecast", one tap away: the plain sentence in both looks, the numbers and intervals in Analyst. */
function BetterEvidence() {
  const analyst = useMode() === "analyst";
  return (
    <Pop kind="info" trigger={<InfoGlyph />} label="Where this comes from" align="start">
      <b class="pop-title">Where this comes from</b>
      <span class="pop-line">{MARKET_EVIDENCE_PLAIN}</span>
      {analyst ? (
        <>
          {MARKET_EVIDENCE.map((e) => (
            <span class="pop-line num" key={e.ledger}>
              {evidenceLine(e)}
            </span>
          ))}
          <span class="pop-line">{MARKET_EVIDENCE_METHOD}</span>
        </>
      ) : null}
    </Pop>
  );
}

function MarketBlock(props: { s: MarketSection; names: Names; wp: WinProbability | null }) {
  const { s, names, wp } = props;
  const c = s.consensus;
  const ours = s.market === "h2h" && wp !== null && wp.model_home !== null ? wp.model_home : null;
  return (
    <li class="mk-block">
      <h3 class="mk-title">{s.title}</h3>
      {c === null ? (
        <p class="small muted">No consensus for this market: the books do not quote one line together.</p>
      ) : (
        <p class="mk-cons">
          {consensusLead(c.n_books, s.books.length)}
          {c.snapshot_utc === null ? "" : `, as of ${stampShort(c.snapshot_utc)}`}: <b class="num">{consensusSentence(s, c, names)}</b>.
        </p>
      )}
      {ours === null ? null : (
        <p class="mk-ours small">
          Our game model, from the bar above (not checked against results): <b class="num">{names.home} {percent(ours)}</b>, <b class="num">{names.away} {percent(1 - ours)}</b>. {MARKET_BETTER_SENTENCE} <BetterEvidence />
        </p>
      )}
      {s.few_books_note === null ? null : (
        <p class="mk-few small" role="note">
          {s.few_books_note.charAt(0).toUpperCase() + s.few_books_note.slice(1)}. This is the price posted before tip, not the price at halftime.
        </p>
      )}
      {s.books.length === 0 ? null : (
        <details class="explain mk-books">
          <summary>
            Each book's price ({s.books.length.toString()} {s.books.length === 1 ? "book" : "books"})
          </summary>
          <div class="explain-body">
            <p class="small muted">Each line: the book's own price, then the market's price implies (its margin taken out), and when it was posted.</p>
            <ul class="plain mk-booklist">
              {s.books.map((b) => (
                <BookRow key={b.book} b={b} s={s} names={names} />
              ))}
            </ul>
          </div>
        </details>
      )}
    </li>
  );
}

export function MarketsBody(props: { m: MarketsView; home: Team; away: Team; wp: WinProbability | null }) {
  const { m } = props;
  const names: Names = { home: props.home.abbr, away: props.away.abbr };
  return (
    <>
      <p class="small mk-note" role="note">
        {m.note}
      </p>
      {PERIODS.map((p) => {
        const secs = ofPeriod(m.sections, p.key);
        if (secs.length === 0) return null;
        return (
          <div class="mk-period" key={p.key}>
            <h3 class="mk-period-title">{p.title}</h3>
            <ul class="plain mk-list">
              {secs.map((s) => (
                <MarketBlock key={s.market} s={s} names={names} wp={props.wp} />
              ))}
            </ul>
          </div>
        );
      })}
      <Explain label="What is a de-vigged price?">
        <p>
          A book's price carries a margin, so the two sides add up to more than 100%. Taking the margin out, in proportion, gives the chance the
          price implies. It is what the market thinks, not what we think.
        </p>
      </Explain>
    </>
  );
}

/** The prices are fetched only with the Market side shown: with it hidden nothing is requested. */
export function loadMarkets(market: boolean, gameId: string): Promise<{ data: MarketsView | null; fromCache: boolean }> {
  return market ? api.gameMarkets(gameId) : Promise.resolve({ data: null, fromCache: false });
}

/** Market lens only: renders nothing (and fetches nothing) when the Market side is hidden, and nothing when this copy of the data carries no prices. */
export function GameMarkets(props: { gameId: string; home: Team; away: Team; wp: WinProbability; market: boolean }) {
  const [state] = useLoad(() => loadMarkets(props.market, props.gameId), [props.gameId, props.market]);
  if (!props.market || state.status !== "ready" || state.data === null || !state.data.available) return null;
  return (
    <section class="panel mk" aria-labelledby="mk-title">
      <h2 id="mk-title">{Q("game-markets")}</h2>
      <MarketsBody m={state.data} home={props.home} away={props.away} wp={props.wp} />
    </section>
  );
}
