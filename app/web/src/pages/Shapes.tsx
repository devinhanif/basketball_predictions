// "Eight ways a game goes": a static Learn page. Hindsight, not a forecast; its content is shapes.ts (nothing is fetched, nothing is about tonight).
import { count } from "../format";
import { Q } from "../questions";
import { longDate } from "../time";
import { topHref } from "../router";
import { exampleText, SHAPES, SHAPES_FRAME, SHAPES_SOURCE, signedPts, type Shape } from "../shapes";
import { PageHead } from "../ui";
import { useMode } from "../prefs";

const S = SHAPES_SOURCE;

function ShapeCard(props: { s: Shape }) {
  const { s } = props;
  return (
    <li class="shape-card">
      <div class="shape-top">
        <h3 class="shape-name">{s.name}</h3>
        <span class="shape-share num">{s.sharePct.toString()}% of games</span>
      </div>
      <p class="shape-happens">{s.happens}</p>
      <p class="shape-shift">
        Starters' points against their own usual: <strong class="num">{signedPts(s.startersPts)}</strong>
        <span class="small muted num"> ({count(s.startersN)} starter player-games)</span>
        {s.benchPts === undefined ? null : (
          <>
            {" "}
            Bench: <strong class="num">{signedPts(s.benchPts)}</strong>
          </>
        )}
      </p>
      <p class="shape-example small muted">
        An example: {exampleText(s.example)}, {longDate(s.example.date)}.
      </p>
    </li>
  );
}

export function Shapes() {
  const simple = useMode() === "simple";
  return (
    <div class="stack shapes-page pb-page">
      <PageHead
        kicker="Learn: eight ways a game goes"
        title={Q("shapes")}
        description="Games grouped by what happened in them, with a real example of each. For understanding, not for picking."
      />
      {simple ? (
        <>
        <p class="shapes-lead">{SHAPES_FRAME.lead}</p>
        <details class="panel explain shapes-frame">
          <summary>Read this first</summary>
          <p>
            {SHAPES_FRAME.after} {SHAPES_FRAME.before} Both are measured on the {S.shareSeason} season:{" "}
            <span class="num">{count(S.usefulnessGames)}</span> games, <span class="num">{count(S.usefulnessPlayerGames)}</span> player-games.
          </p>
          <p>{SHAPES_FRAME.fourLabels}</p>
          <p class="small muted">
            Back to <a href={topHref("combo")}>If the game goes like this</a>.
          </p>
        </details>
        </>
      ) : (
        <section class="panel shapes-frame" aria-labelledby="shapes-frame-h">
          <h2 id="shapes-frame-h">Read this first</h2>
          <p>{SHAPES_FRAME.lead}</p>
          <p>
            {SHAPES_FRAME.after} {SHAPES_FRAME.before} Both are measured on the {S.shareSeason} season:{" "}
            <span class="num">{count(S.usefulnessGames)}</span> games, <span class="num">{count(S.usefulnessPlayerGames)}</span> player-games.
          </p>
          <p>{SHAPES_FRAME.fourLabels}</p>
          <p class="small muted">
            Back to <a href={topHref("combo")}>If the game goes like this</a>.
          </p>
        </section>
      )}
      <section aria-labelledby="shapes-cards-h" class="shapes-cards">
        <h2 id="shapes-cards-h">The eight, most common first</h2>
        <p class="small muted">
          Shares: <span class="num">{count(S.shareGames)}</span> games of the {S.shareSeason} regular season, rounded, so they add to a little over 100%.
          Points: each shape's starters, against their own average over their previous games that season (up to 20), measured on the{" "}
          {S.shiftSeasons} seasons.
        </p>
        <ul class="shape-list">
          {SHAPES.map((s) => (
            <ShapeCard key={s.id} s={s} />
          ))}
        </ul>
      </section>
    </div>
  );
}
