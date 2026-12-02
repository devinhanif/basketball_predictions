// The night's open games with their game pages loaded (the book's lines, the rung chances, the game model's win number), shared by the slip builder
// and the parlay finder. A game whose page could not be loaded is offered with the combo file's own lines and no what-if teams.
import { useEffect, useMemo, useState } from "preact/hooks";
import { api } from "../api";
import type { GameDetail } from "../types";
import type { Ctx } from "./Bits";
import { candidatesOf, type Cand } from "./ComboBuild";
import { withBookLines } from "./bookLines";
import { hasTipped } from "./script";
import type { ComboGame, TeamWinLeg } from "./types";

/** The game model's chance that the home team wins, as the game page shows it. NOT a checked chance: it only sets the split point of the what-if, and no screen prints it. null when the game has none. */
export const pHomeOf = (d: GameDetail | null): number | null => {
  const p = d?.win_probability.model_home;
  return p === null || p === undefined || !(p > 0 && p < 1) ? null : p;
};

/** The two what-if conditions of a game (never legs), or none when the game has no win number. */
export function winLegsOf(g: ComboGame, d: GameDetail | null): TeamWinLeg[] {
  const p = pHomeOf(d);
  if (p === null) return [];
  return [g.home_team, g.away_team].map((team) => ({ kind: "team_win", game_id: g.game_id, team, p_home: p }));
}

export interface Night {
  open: ComboGame[];
  closed: number;
  details: Record<string, GameDetail | null>;
  loaded: boolean;
  cands: Cand[];
}

export function useNight(ctx: Ctx): Night {
  const open = useMemo(() => ctx.payload.games.filter((g) => !hasTipped(g, ctx.clock)), [ctx]);
  const [details, setDetails] = useState<Record<string, GameDetail | null>>({});
  const openIds = open.map((g) => g.game_id).join(",");
  useEffect(() => {
    let live = true;
    for (const g of open) {
      api.game(g.game_id).then(
        (r) => {
          if (live) setDetails((d) => ({ ...d, [g.game_id]: r.data }));
        },
        () => {
          if (live) setDetails((d) => ({ ...d, [g.game_id]: null }));
        },
      );
    }
    return () => {
      live = false;
    };
  }, [openIds]);
  const loaded = open.every((g) => g.game_id in details);
  const cands = useMemo(
    () =>
      open.flatMap((g) => {
        const d = details[g.game_id] ?? null;
        const pg = d === null ? g : withBookLines(g, d, ctx.payload.shared);
        return candidatesOf(ctx, g, pg, d);
      }),
    [open, details, ctx],
  );
  return { open, closed: ctx.payload.games.length - open.length, details, loaded, cands };
}
