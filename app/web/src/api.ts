import type {
  Calibration,
  CardView,
  GameDetail,
  FactorsView,
  Reasons,
  GameKnows,
  MarketsView,
  GuessDeck,
  GuessReveal,
  PlayerKnows,
  GameResult,
  Meta,
  ProbAtLine,
  ParlayState,
  Slate,
  SlateListItem,
  SlateResults,
  SeasonLog,
  SwipeDeck,
} from "./types";
import { ApiError, failureFromAnswer, failureFromNetwork } from "./errors";
import type { LegBreakdown, Side } from "./legTypes";
import type { LegEdges } from "./edges";
import type { TopParlays, TpResult } from "./topParlays";
import { getRaw, warmGames, type Raw } from "./transport";
import { parseDesk, type Desk } from "./desk";
import { clearMiss, missedRecently, noteMiss } from "./missMemo";
import type { LiveList, Play } from "./live";
import type { ScenariosView } from "./sits";
import type { ComboEnvelope } from "./combo/types";

export { warmGames };

/** Result of a fetch: the data, and whether the service worker served a saved copy. */
export interface Loaded<T> {
  data: T;
  fromCache: boolean;
}

/** One answer from the API, or the typed failure (ApiError) when there was none or it was a refusal. */
async function answer(path: string): Promise<Raw> {
  try {
    return await getRaw(path);
  } catch (e) {
    const online = typeof navigator === "undefined" || navigator.onLine;
    throw new ApiError(failureFromNetwork(path, online, e instanceof Error ? e.message : null));
  }
}

/** The ApiError for a non-2xx answer. */
function refusal(r: Raw, path: string): ApiError {
  return new ApiError(failureFromAnswer(r.status, r.body, path, r.requestId ?? null));
}

export async function getJson<T>(path: string): Promise<Loaded<T>> {
  const r = await answer(path);
  if (r.status < 200 || r.status >= 300) throw refusal(r, path);
  return { data: r.body as T, fromCache: r.fromCache };
}

/** Top-parlays file for a date. 404 means no file (a first-class state); 422 means the API refused it. */
export async function getTopParlays(date: string): Promise<Loaded<TpResult>> {
  const path = `/api/top-parlays/${encodeURIComponent(date)}`;
  const key = `tp:${date}`;
  if (missedRecently(key)) return { data: { kind: "missing" }, fromCache: false };
  const r = await answer(path);
  if (r.status === 404) {
    noteMiss(key);
    return { data: { kind: "missing" }, fromCache: r.fromCache };
  }
  clearMiss(key);
  if (r.status === 422) {
    const detail = (r.body as { detail?: string } | null)?.detail;
    return { data: { kind: "refused", detail: detail ?? "refused" }, fromCache: r.fromCache };
  }
  if (r.status < 200 || r.status >= 300) throw refusal(r, path);
  return { data: { kind: "ok", data: r.body as TopParlays }, fromCache: r.fromCache };
}

/** The night's combo file. 404 means no file (a first-class state, never a sample); 422 means the API refused it. */
export type ComboResultState = { kind: "ok"; data: ComboEnvelope } | { kind: "missing" } | { kind: "refused"; detail: string };

/** The nights that have a combo file, oldest first. */
export const getComboNights = (): Promise<Loaded<{ nights: string[] }>> => getJson<{ nights: string[] }>("/api/combo");

export async function getCombo(date: string): Promise<Loaded<ComboResultState>> {
  const path = `/api/combo/${encodeURIComponent(date)}`;
  const r = await answer(path);
  if (r.status === 404) return { data: { kind: "missing" }, fromCache: r.fromCache };
  if (r.status === 422) {
    const detail = (r.body as { detail?: string } | null)?.detail;
    return { data: { kind: "refused", detail: detail ?? "refused" }, fromCache: r.fromCache };
  }
  if (r.status < 200 || r.status >= 300) throw refusal(r, path);
  return { data: { kind: "ok", data: r.body as ComboEnvelope }, fromCache: r.fromCache };
}

/** 'If a teammate sits' for a game. A 404 (an old server, or a saved snapshot that does not carry it) is a plain
 * "no scenarios here", not an error screen. */
export async function getScenarios(id: string): Promise<Loaded<ScenariosView>> {
  const path = `/api/games/${encodeURIComponent(id)}/scenarios`;
  const r = await answer(path);
  if (r.status === 404) {
    const none: ScenariosView = {
      game_id: id,
      available: false,
      reason: "This copy of the data does not carry 'if a teammate sits' scenarios.",
      made_at: null,
      evidence: [],
      not_modelled: [],
      sitters: [],
    };
    return { data: none, fromCache: r.fromCache };
  }
  return getJson<ScenariosView>(path);
}

/** A copy of the API or a saved page that has no route for these answers (404) means "not available", never an error screen. */
async function getOptional<T extends { available: boolean }>(path: string, none: T): Promise<Loaded<T>> {
  const r = await answer(path);
  if (r.status === 404) return { data: none, fromCache: r.fromCache };
  if (r.status < 200 || r.status >= 300) throw refusal(r, path);
  return { data: r.body as T, fromCache: r.fromCache };
}

const NO_FACTORS = (id: string): FactorsView => ({ game_id: id, available: false, before_date: "", season: [], league: null, final: false, played: [], notes: [] });
const NO_MARKETS = (id: string): MarketsView => ({ game_id: id, available: false, note: "", sections: [] });

const NO_REASONS = (g: string, p: number, s: string): Reasons => ({ game_id: g, player_id: p, stat: s, available: false, heading: "", note: "", made_at: null, items: [] });

export const api = {
  reasons: (g: string, p: number, s: string) => getOptional<Reasons>(`/api/reasons/${encodeURIComponent(g)}/${p.toString()}/${encodeURIComponent(s)}`, NO_REASONS(g, p, s)),
  gameFactors: (id: string) => getOptional<FactorsView>(`/api/games/${encodeURIComponent(id)}/factors`, NO_FACTORS(id)),
  gameMarkets: (id: string) => getOptional<MarketsView>(`/api/games/${encodeURIComponent(id)}/markets`, NO_MARKETS(id)),
  combo: getCombo,
  comboNights: getComboNights,
  topParlays: getTopParlays,
  meta: () => getJson<Meta>("/api/meta"),
  slates: () => getJson<SlateListItem[]>("/api/slates"),
  slate: (date: string) => getJson<Slate>(`/api/slates/${encodeURIComponent(date)}`),
  game: (id: string) => getJson<GameDetail>(`/api/games/${encodeURIComponent(id)}`),
  scenarios: getScenarios,
  seasonLog: (gameId: string, playerId: number) => getJson<SeasonLog>(`/api/season-log/${encodeURIComponent(gameId)}/${playerId.toString()}`),
  gameResult: (id: string) => getJson<GameResult>(`/api/games/${encodeURIComponent(id)}/result`),
  results: (date: string) => getJson<SlateResults>(`/api/slates/${encodeURIComponent(date)}/results`),
  swipe: (date: string, seed: number, n = 24) =>
    getJson<SwipeDeck>(`/api/slates/${encodeURIComponent(date)}/swipe?seed=${seed}&n=${n}`),
  breakdown: (gameId: string, playerId: number, stat: string, line: number | null, side: Side) =>
    getJson<LegBreakdown>(
      `/api/breakdown/${encodeURIComponent(gameId)}/${playerId.toString()}/${encodeURIComponent(stat)}?side=${side}${
        line === null ? "" : `&line=${line.toString()}`
      }`,
    ),
  card: (gameId: string, playerId: number, stat: string) =>
    getJson<CardView>(`/api/card/${encodeURIComponent(gameId)}/${playerId.toString()}/${encodeURIComponent(stat)}`),
  parlay: () => getJson<ParlayState>("/api/parlay-of-the-day"),
  edges: (gameId: string, playerId: number, stat: string) =>
    getJson<LegEdges>(`/api/edges/${encodeURIComponent(gameId)}/${playerId.toString()}/${encodeURIComponent(stat)}`),
  calibration: () => getJson<Calibration>("/api/track-record/calibration"),
  guessDeck: (seed: number, n = 12) => getJson<GuessDeck>(`/api/track-record/guess?seed=${seed.toString()}&n=${n.toString()}`),
  guessReveal: (gameId: string, playerId: number, stat: string) =>
    getJson<GuessReveal>(`/api/track-record/guess/${encodeURIComponent(gameId)}/${playerId.toString()}/${encodeURIComponent(stat)}`),
  knowsGame: (gameId: string) => getJson<GameKnows>(`/api/knows/${encodeURIComponent(gameId)}`),
  knowsPlayer: (gameId: string, playerId: number, stat: string) =>
    getJson<PlayerKnows>(`/api/knows/${encodeURIComponent(gameId)}/${playerId.toString()}/${encodeURIComponent(stat)}`),
  liveList: (date: string) => getJson<LiveList>(`/api/live/${encodeURIComponent(date)}`),
  livePlays: (eventId: string, before: number, limit = 100) =>
    getJson<{ plays: Play[]; more: boolean }>(
      `/api/live/${encodeURIComponent(eventId)}/plays?before=${before.toString()}&limit=${limit.toString()}`,
    ),
  liveCheckpoint: (eventId: string) => getJson<LiveCheckpoint>(`/api/live/${encodeURIComponent(eventId)}/checkpoint`),
  propAtLine: (gameId: string, playerId: number, stat: string, line: number) =>
    getJson<ProbAtLine>(
      `/api/props/${encodeURIComponent(gameId)}/${playerId.toString()}/${encodeURIComponent(stat)}?line=${line.toString()}`,
    ),
};

export interface LiveCheckpoint {
  game_id: string;
  label: string;
  available: boolean;
  reason?: string;
  checkpoint?: number;
  e_used?: number;
  support?: string;
  period?: number;
  clock?: string;
  known_at?: string;
  rows?: { player: string; stat: string; k: number; p_model: number; cur: number; minutes: number; fouls: number }[];
}

export interface TopContract {
  side: Side;
  threshold: number;
  title: string;
  ticker: string;
  price: number;
  fees: number;
  ev: number;
  ev_low: number | null;
  model_prob: number;
  prob_lo: number | null;
  prob_hi: number | null;
  price_ts: string;
  game_id: string;
  player_id: number;
  player: string;
  team: string | null;
  stat: string;
  matchup: string;
  tip_utc: string | null;
  /** Stored fields for a plain-words reason; each null when the record does not carry it. Absent from an older API. */
  context?: ContractContext;
}
export interface ContractContext {
  model_weight: number | null;
  n_settled_track: number | null;
  spread: number | null;
  p_play: number | null;
  proj_minutes: number | null;
  mean_cond: number | null;
  teammates_out: string[];
}
export interface TopContracts {
  report_date: string | null;
  n_priced: number;
  n_positive: number;
  contracts: TopContract[];
}
export const getTopContracts = (n = 12): Promise<Loaded<TopContracts>> => getJson<TopContracts>(`/api/contracts/top?n=${n.toString()}`);

export type DeskState = { kind: "absent" } | { kind: "refused"; detail: string } | { kind: "ready"; desk: Desk };

/** The Jarvis Desk export. 404 means this API does not serve one (public API, or none written yet): a normal state. */
export async function getDesk(): Promise<DeskState> {
  if (missedRecently("desk")) return { kind: "absent" };
  const r = await getRaw("/api/desk");
  if (r.status === 404) {
    noteMiss("desk");
    return { kind: "absent" };
  }
  clearMiss("desk");
  if (r.status === 422) return { kind: "refused", detail: (r.body as { detail?: string } | null)?.detail ?? "refused" };
  if (r.status < 200 || r.status >= 300) return { kind: "absent" };
  const desk = parseDesk(r.body);
  return desk ? { kind: "ready", desk } : { kind: "refused", detail: "the desk file is not a schema 1 export" };
}
