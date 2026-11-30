import { apiFootball } from "./api-football";
import { LEAGUES } from "./leagues";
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

export { ProviderError } from "./provider";
export type * from "./types";
