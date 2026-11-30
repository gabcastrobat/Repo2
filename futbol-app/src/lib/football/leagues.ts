import type { LeagueInfo, Region } from "./types";

/**
 * Ligas seguidas por la app (IDs de API-Football).
 * Puedes añadir o quitar ligas aquí: toda la app se adapta.
 */
export const LEAGUES: LeagueInfo[] = [
  // Europa
  { id: 39, name: "Premier League", short: "Premier", country: "Inglaterra", region: "europa", calendar: "split" },
  { id: 140, name: "LaLiga", short: "LaLiga", country: "España", region: "europa", calendar: "split" },
  { id: 135, name: "Serie A", short: "Serie A", country: "Italia", region: "europa", calendar: "split" },
  { id: 78, name: "Bundesliga", short: "Bundesliga", country: "Alemania", region: "europa", calendar: "split" },
  { id: 61, name: "Ligue 1", short: "Ligue 1", country: "Francia", region: "europa", calendar: "split" },
  { id: 94, name: "Primeira Liga", short: "Portugal", country: "Portugal", region: "europa", calendar: "split" },
  { id: 88, name: "Eredivisie", short: "Eredivisie", country: "Países Bajos", region: "europa", calendar: "split" },
  { id: 2, name: "UEFA Champions League", short: "Champions", country: "Europa", region: "europa", calendar: "split", cup: true },
  { id: 3, name: "UEFA Europa League", short: "Europa L.", country: "Europa", region: "europa", calendar: "split", cup: true },
  // América
  { id: 239, name: "Liga BetPlay", short: "BetPlay", country: "Colombia", region: "america", calendar: "calendar" },
  { id: 262, name: "Liga MX", short: "Liga MX", country: "México", region: "america", calendar: "split" },
  { id: 128, name: "Liga Profesional", short: "Argentina", country: "Argentina", region: "america", calendar: "calendar" },
  { id: 71, name: "Brasileirão Serie A", short: "Brasileirão", country: "Brasil", region: "america", calendar: "calendar" },
  { id: 253, name: "MLS", short: "MLS", country: "EE. UU.", region: "america", calendar: "calendar" },
  { id: 265, name: "Primera División", short: "Chile", country: "Chile", region: "america", calendar: "calendar" },
  { id: 242, name: "Liga Pro", short: "Ecuador", country: "Ecuador", region: "america", calendar: "calendar" },
  { id: 281, name: "Liga 1", short: "Perú", country: "Perú", region: "america", calendar: "calendar" },
  { id: 13, name: "CONMEBOL Libertadores", short: "Libertadores", country: "Sudamérica", region: "america", calendar: "calendar", cup: true },
  { id: 11, name: "CONMEBOL Sudamericana", short: "Sudamericana", country: "Sudamérica", region: "america", calendar: "calendar", cup: true },
];

export const LEAGUE_IDS = new Set(LEAGUES.map((l) => l.id));

export function leagueById(id: number) {
  return LEAGUES.find((l) => l.id === id);
}

export function leaguesByRegion(region?: Region | null) {
  return region ? LEAGUES.filter((l) => l.region === region) : LEAGUES;
}

export function regionOfLeague(id: number): Region | undefined {
  return leagueById(id)?.region;
}

/** Temporada vigente en formato API-Football (año de inicio). */
export function currentSeason(league: LeagueInfo, now = new Date()): number {
  const y = now.getUTCFullYear();
  if (league.calendar === "calendar") return y;
  return now.getUTCMonth() >= 6 ? y : y - 1; // desde julio arranca la temporada nueva
}
