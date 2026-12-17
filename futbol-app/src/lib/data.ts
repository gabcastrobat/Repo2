import { after } from "next/server";
import { predictMatch, type MatchPrediction } from "./analysis";
import { football } from "./football";
import { LEAGUES, regionOfLeague } from "./football/leagues";
import type { Match, MatchDetail, MatchOdds, Region, StandingRow } from "./football/types";
import { type TrackInput, recordQuietly } from "./tracking";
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

/**
 * Predicción para una lista de partidos.
 *  - `details`: estadísticas en vivo (tiros, rojas) por partido, si se cargaron.
 *  - `track`: guarda los pronósticos pre-partido para medir el modelo (después de responder, no demora la página).
 */
export async function predictionsFor(matches: Match[], odds: MatchOdds[] = [], opts: { details?: Map<number, MatchDetail | null>; track?: boolean } = {}) {
  const byId = new Map(odds.map((o) => [o.fixtureId, o]));
  const list = await Promise.all(
    matches.map(async (m) => [m.id, await predictMatch(m, opts.details?.get(m.id) ?? null, byId.get(m.id)).catch(() => null)] as const),
  );
  const out = new Map<number, MatchPrediction>();
  for (const [id, p] of list) if (p) out.set(id, p);
  if (opts.track) {
    const items: TrackInput[] = matches.filter((m) => out.has(m.id)).map((m) => ({ match: m, analysis: out.get(m.id)!, odds: byId.get(m.id) }));
    trackLater(items);
  }
  return { predictions: out };
}

/** Registra el seguimiento después de enviar la respuesta (fuera de una petición, lo hace en el acto). */
export function trackLater(items: TrackInput[]) {
  if (!items.length) return;
  try {
    after(() => recordQuietly(items));
  } catch {
    void recordQuietly(items);
  }
}

/** Detalles (estadísticas en vivo) de varios partidos, de a pocos para no saturar la fuente. */
export async function detailsFor(matches: Match[], limit = 6) {
  const out = new Map<number, MatchDetail | null>();
  for (let i = 0; i < matches.length; i += limit) {
    const chunk = matches.slice(i, i + limit);
    const got = await Promise.all(chunk.map((m) => football().matchDetail(m.id).catch(() => null)));
    chunk.forEach((m, k) => out.set(m.id, got[k]));
  }
  return out;
}
