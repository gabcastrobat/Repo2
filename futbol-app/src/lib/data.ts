import { predictFromStandings, type MatchPrediction } from "./analysis";
import { football } from "./football";
import { LEAGUES, regionOfLeague } from "./football/leagues";
import type { Match, Region, StandingRow } from "./football/types";
import { addDays, isValidDate, isoDate } from "./dates";

export type SP = Promise<Record<string, string | string[] | undefined>>;

export async function readParams(sp: SP) {
  const raw = await sp;
  const out: Record<string, string | undefined> = {};
  for (const [k, v] of Object.entries(raw)) out[k] = Array.isArray(v) ? v[0] : v;
  return out;
}

export function regionParam(v?: string): Region | undefined {
  return v === "europa" || v === "america" ? v : undefined;
}

export function dateParam(v?: string) {
  return isValidDate(v) ? v : isoDate();
}

export function dateOptions(backDays = 1, forwardDays = 3) {
  const today = isoDate();
  return Array.from({ length: backDays + forwardDays + 1 }, (_, i) => addDays(today, i - backDays));
}

export const LEAGUE_ORDER = LEAGUES.map((l) => l.id);

export function filterRegion(matches: Match[], region?: Region) {
  return region ? matches.filter((m) => regionOfLeague(m.league.id) === region) : matches;
}

export async function standingsMap(leagueIds: number[]) {
  const ids = [...new Set(leagueIds)];
  const entries = await Promise.all(
    ids.map(async (id) => [id, await football().standings(id).catch(() => [] as StandingRow[])] as const),
  );
  return new Map<number, StandingRow[]>(entries);
}

/** Predicción (sin estadísticas en vivo detalladas) para una lista de partidos. */
export async function predictionsFor(matches: Match[]) {
  const map = await standingsMap(matches.map((m) => m.league.id));
  const out = new Map<number, MatchPrediction>();
  for (const m of matches) out.set(m.id, predictFromStandings(m, map.get(m.league.id) ?? []));
  return { predictions: out, standings: map };
}
