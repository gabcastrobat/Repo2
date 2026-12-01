import { apiFootball, effectiveSeason } from "./api-football";
import { LEAGUES, currentSeason, leagueById } from "./leagues";
import { MOCK_LEAGUE_IDS, mockProvider } from "./mock";
import type { FootballProvider } from "./provider";

export function isDemo() {
  return !process.env.API_FOOTBALL_KEY;
}

export function football(): FootballProvider {
  return isDemo() ? mockProvider : apiFootball;
}

/** Ligas con datos en el proveedor activo (el demo solo simula algunas). */
export function availableLeagues() {
  return isDemo() ? LEAGUES.filter((l) => MOCK_LEAGUE_IDS.includes(l.id)) : LEAGUES;
}

/**
 * Aviso cuando el plan de la API obliga a mostrar una temporada anterior a la actual.
 * Llamar DESPUÉS de cargar los datos de la liga (así ya se sabe qué permite el plan).
 */
export async function seasonNotice(leagueId: number): Promise<string | null> {
  if (isDemo()) return null;
  const league = leagueById(leagueId);
  if (!league) return null;
  const wanted = currentSeason(league);
  const shown = await effectiveSeason(wanted);
  if (shown >= wanted) return null;
  const label = (y: number) => (league.calendar === "split" ? `${y}/${String(y + 1).slice(2)}` : String(y));
  return `Mostrando la temporada ${label(shown)}: el plan gratis de API-Football no incluye la temporada ${label(wanted)}.`;
}

export { PlanError, ProviderError, isPlanError, planMessage } from "./provider";
export type * from "./types";
