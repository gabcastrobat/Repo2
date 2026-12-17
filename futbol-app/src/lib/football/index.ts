import { apiFootball, effectiveSeason } from "./api-football";
import { espn } from "./espn";
import { LEAGUES, currentSeason, leagueById } from "./leagues";
import { MOCK_LEAGUE_IDS, mockProvider } from "./mock";
import type { FootballProvider } from "./provider";

export type DataSource = "espn" | "api-football" | "demo";

/**
 * Fuente de datos:
 *  - "espn" (por defecto): temporada actual y en vivo, gratis y sin key.
 *  - "api-football": solo con DATA_SOURCE=api-football y un plan PAGO (el gratis solo da temporadas viejas).
 *  - "demo": datos simulados (DATA_SOURCE=demo).
 */
export function dataSource(): DataSource {
  const s = (process.env.DATA_SOURCE ?? "").trim().toLowerCase();
  if (s === "demo") return "demo";
  if (s === "api-football" && process.env.API_FOOTBALL_KEY) return "api-football";
  return "espn";
}

export function isDemo() {
  return dataSource() === "demo";
}

export function football(): FootballProvider {
  const s = dataSource();
  return s === "demo" ? mockProvider : s === "api-football" ? apiFootball : espn;
}

export const SOURCE_LABEL: Record<DataSource, string> = {
  espn: "ESPN (temporada actual, en vivo)",
  "api-football": "API-Football (en vivo)",
  demo: "Modo demostración (simulado)",
};

/** Ligas con datos en el proveedor activo (el demo solo simula algunas). */
export function availableLeagues() {
  return isDemo() ? LEAGUES.filter((l) => MOCK_LEAGUE_IDS.includes(l.id)) : LEAGUES;
}

/**
 * Aviso cuando el plan de la API obliga a mostrar una temporada anterior a la actual.
 * Llamar DESPUÉS de cargar los datos de la liga (así ya se sabe qué permite el plan).
 */
export async function seasonNotice(leagueId: number): Promise<string | null> {
  if (dataSource() !== "api-football") return null;
  const league = leagueById(leagueId);
  if (!league) return null;
  const wanted = currentSeason(league);
  const shown = await effectiveSeason(wanted);
  if (shown >= wanted) return null;
  const label = (y: number) => (league.calendar === "split" ? `${y}/${String(y + 1).slice(2)}` : String(y));
  return `Mostrando la temporada ${label(shown)}: el plan gratis de API-Football no incluye la temporada ${label(wanted)}. Quita DATA_SOURCE=api-football para usar ESPN con la temporada actual.`;
}

export { PlanError, ProviderError, isPlanError, planMessage } from "./provider";
export type * from "./types";
