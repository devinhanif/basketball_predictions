import { Avatar } from "../Avatar";
import { useMemo } from "preact/hooks";
import { Explain, RecordBoard, ResetPicks } from "../components";
import { priceText, lineText, longDate, pct } from "../format";
import { IS_ARTIFACT } from "../env";
import { PICKS_NOTE, summarize, viewTag, type Pick, type Settled } from "../ledger";
import { FriendsPicks, ShareNote, useLedger } from "../SharedUI";
import { MIN_LEGS } from "../stats";
import { useSettled } from "../useSettled";
import { didText } from "../words";
import { useLens } from "../prefs";
import { PageHead, StateBlock } from "../ui";

function download(picks: Pick[]): void {
  const blob = new Blob([JSON.stringify(picks, null, 1)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "my-paper-picks.json";
  a.click();
  URL.revokeObjectURL(url);
}

const BADGE = { win: "Hit", loss: "Miss", push: "Push" } as const;

/** The player id inside a prop id ("game:player:stat"), or null when the id has another shape. */
function playerIdOf(propId: string): number | null {
  const n = Number(propId.split(":")[1]);
  return Number.isInteger(n) && n > 0 ? n : null;
}

function PickRow({ p, s, isOpen }: { p: Pick; s: Settled | undefined; isOpen: boolean }) {
  const market = useLens() === "market";
  const skipped = p.side === "skip";
  const cls = skipped ? "skip" : s ? s.outcome : "open";
  const badge = skipped ? "Skip" : s ? BADGE[s.outcome] : "Open";
  let title: string;
  if (skipped) title = `${p.player}: you skipped this one`;
  else if (s) {
    title = `${p.player} ${didText(p.stat, s.row.actual)}`;
    if (s.outcome === "push") title += ", right on the line";
  } else title = isOpen ? `${p.player}: waiting on the game` : p.player;
  return (
    <li class={`pick ${cls}`}>
      <Avatar name={p.player} team={p.team} playerId={playerIdOf(p.prop_id)} size="sm" remote />
      <span class="badge">{badge}</span>
      <div class="pick-body">
        <div class="pick-title">
          {title}
          {viewTag(p) ? <span class={`tag view-${viewTag(p) === "blind" ? "blind" : "saw"}`}>{viewTag(p)}</span> : null}
        </div>
        <div class="pick-sub num">
          {skipped ? "" : `You took ${p.side} ${lineText(p.line)}${market ? ` (${priceText(p.side === "over" ? p.over_price : p.under_price)})` : ""}. `}
          {p.team} vs {p.opponent}, {longDate(p.slate_date)}
        </div>
      </div>
    </li>
  );
}

export function Picks() {
  const market = useLens() === "market";
  const picks = useLedger();
  const { results, settled, open } = useSettled(picks);
  const sum = useMemo(() => summarize(picks, settled), [picks, settled]);

  if (picks.length === 0) {
    return (
      <div class="stack">
        <PageHead kicker="Pretend picks" title="My picks" description="Your own over or under guesses from Swipe, graded against the real box score. Nothing here is real money." />
        <StateBlock
          kind="empty"
          title="No picks yet"
          action={
            <a class="btn primary" href="#/swipe">
              Make some picks
            </a>
          }
        >
          Swipe a few cards. Each one gets graded against what really happened, and your record shows up here.
        </StateBlock>
        <ShareNote />
        <FriendsPicks />
      </div>
    );
  }

  return (
    <div class="stack">
      <PageHead
        kicker="Pretend picks"
        title="My picks"
        description={
          IS_ARTIFACT
            ? "Pretend picks, saved on this device and shared with the people who open this link. Each is graded against the real box score."
            : "Pretend picks, saved only on this device. Each is graded against the real box score."
        }
        actions={
          <a class="btn primary" href="#/swipe">
            Make more picks
          </a>
        }
      />
      <ShareNote />

      {results.status === "error" ? (
        <div class="panel error" role="alert">
          <p style={{ margin: 0 }}>
            We could not fetch the results, so nothing is graded yet. <span class="idtext">{results.message}</span>
          </p>
        </div>
      ) : null}

      <RecordBoard settled={settled} loading={results.status === "loading"} picks={sum.n_picks} />

      {sum.decided > 0 ? (
        <section class="panel" aria-labelledby="sum-h">
          <h2 id="sum-h">{market ? "You vs the odds" : "Your picks"}</h2>
          <p>
            Your picks won <b class="num">{pct(sum.wins / sum.decided)}</b> ({sum.wins} of {sum.decided}).{" "}
            {market && sum.mean_market !== null ? (
              <>
                The sportsbook's prices said the sides you took would win about <b class="num">{pct(sum.mean_market)}</b> of the
                time
              </>
            ) : null}
            .
          </p>
          <p class="small muted num">
            {sum.enough && sum.hit_ci
              ? `The 95% range for your win rate is ${pct(sum.hit_ci[0])} to ${pct(sum.hit_ci[1])}. `
              : `Only ${sum.decided.toString()} graded, which is not enough to say whether this is skill or luck (we want at least ${MIN_LEGS.toString()}). `}
            {sum.pushes > 0 ? `${sum.pushes.toString()} landed exactly on the line and are left out. ` : ""}
            {sum.n_skips > 0 ? `${sum.n_skips.toString()} skipped.` : ""}
          </p>
          <Explain>
            {market ? (
              <p>
                "Won" means you picked the right side of the line. The sportsbook's price turns into a chance once you remove
                its built-in margin: a side priced like a 52% shot should win about 52 times in 100. If your win rate sits
                near those numbers, you did about as well as the odds said you would.
              </p>
            ) : (
              <p>
                "Won" means you picked the right side of the line. We do not set our model's chances against these results: the
                calibrated model is under a locked test this season, and its results appear after it reads (about Dec 1).
              </p>
            )}
            <p>With a small number of picks, a hot or cold streak says very little. Differences here are mostly luck.</p>
          </Explain>
        </section>
      ) : null}

      <section class="panel" aria-labelledby="led-h">
        <div class="row between wrap picks-ledger-head">
          <h2 id="led-h">Your picks ({picks.length})</h2>
          <div class="row">
            {IS_ARTIFACT ? null : (
              <button type="button" class="btn" onClick={() => { download(picks); }}>
                Download
              </button>
            )}
            <ResetPicks onReset={() => undefined} />
          </div>
        </div>
        <ul class="picks">
          {[...picks].reverse().map((p) => (
            <PickRow key={p.id} p={p} s={settled.find((x) => x.pick.id === p.id)} isOpen={open.some((o) => o.id === p.id)} />
          ))}
        </ul>
        <p class="small muted">{PICKS_NOTE}</p>
      </section>
      <FriendsPicks />
    </div>
  );
}
