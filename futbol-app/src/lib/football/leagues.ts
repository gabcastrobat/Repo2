import type { LeagueInfo, Region } from "./types";

/**
 * Ligas seguidas por la app (IDs de API-Football, que la app usa como identificador interno).
 * `espn` = código de la liga en ESPN (fuente por defecto, temporada actual y en vivo).
 * `level` = nivel de la liga en escala logarítmica de goles frente a la Premier League (0).
 *   Sirve para comparar equipos de ligas distintas (Champions, Libertadores, amistosos):
 *   -0.4 ≈ un equipo promedio de esa liga marca un 33% menos y recibe un 50% más que uno promedio de la Premier.
 *   En las copas es el nivel que se asume para equipos de ligas que la app no sigue.
 *   Son estimaciones a partir de coeficientes UEFA/CONMEBOL y rankings de clubes; ajústalas si quieres.
 * Puedes añadir o quitar ligas aquí: toda la app se adapta.
 */
export const LEAGUES: LeagueInfo[] = [
  // Europa
  { id: 39, name: "Premier League", short: "Premier", country: "Inglaterra", region: "europa", calendar: "split", espn: "eng.1", level: 0 },
  { id: 140, name: "LaLiga", short: "LaLiga", country: "España", region: "europa", calendar: "split", espn: "esp.1", level: -0.08 },
  { id: 135, name: "Serie A", short: "Serie A", country: "Italia", region: "europa", calendar: "split", espn: "ita.1", level: -0.1 },
  { id: 78, name: "Bundesliga", short: "Bundesliga", country: "Alemania", region: "europa", calendar: "split", espn: "ger.1", level: -0.12 },
  { id: 61, name: "Ligue 1", short: "Ligue 1", country: "Francia", region: "europa", calendar: "split", espn: "fra.1", level: -0.22 },
  { id: 94, name: "Primeira Liga", short: "Portugal", country: "Portugal", region: "europa", calendar: "split", espn: "por.1", level: -0.36 },
  { id: 88, name: "Eredivisie", short: "Eredivisie", country: "Países Bajos", region: "europa", calendar: "split", espn: "ned.1", level: -0.38 },
  { id: 2, name: "UEFA Champions League", short: "Champions", country: "Europa", region: "europa", calendar: "split", cup: true, espn: "uefa.champions", level: -0.45 },
  { id: 3, name: "UEFA Europa League", short: "Europa L.", country: "Europa", region: "europa", calendar: "split", cup: true, espn: "uefa.europa", level: -0.45 },
  // América
  { id: 239, name: "Liga BetPlay", short: "BetPlay", country: "Colombia", region: "america", calendar: "calendar", espn: "col.1", level: -0.62 },
  { id: 262, name: "Liga MX", short: "Liga MX", country: "México", region: "america", calendar: "split", espn: "mex.1", level: -0.5 },
  { id: 128, name: "Liga Profesional", short: "Argentina", country: "Argentina", region: "america", calendar: "calendar", espn: "arg.1", level: -0.48 },
  { id: 71, name: "Brasileirão Serie A", short: "Brasileirão", country: "Brasil", region: "america", calendar: "calendar", espn: "bra.1", level: -0.38 },
  { id: 253, name: "MLS", short: "MLS", country: "EE. UU.", region: "america", calendar: "calendar", espn: "usa.1", level: -0.52 },
  { id: 265, name: "Primera División", short: "Chile", country: "Chile", region: "america", calendar: "calendar", espn: "chi.1", level: -0.66 },
  { id: 242, name: "Liga Pro", short: "Ecuador", country: "Ecuador", region: "america", calendar: "calendar", espn: "ecu.1", level: -0.62 },
  { id: 281, name: "Liga 1", short: "Perú", country: "Perú", region: "america", calendar: "calendar", espn: "per.1", level: -0.72 },
  { id: 13, name: "CONMEBOL Libertadores", short: "Libertadores", country: "Sudamérica", region: "america", calendar: "calendar", cup: true, espn: "conmebol.libertadores", level: -0.72 },
  { id: 11, name: "CONMEBOL Sudamericana", short: "Sudamericana", country: "Sudamérica", region: "america", calendar: "calendar", cup: true, espn: "conmebol.sudamericana", level: -0.72 },
];

export const LEAGUE_IDS = new Set(LEAGUES.map((l) => l.id));

const BY_SLUG = new Map(LEAGUES.map((l) => [l.espn, l]));

export function leagueById(id: number) {
  return LEAGUES.find((l) => l.id === id);
}

export function leagueBySlug(slug?: string | null) {
  return slug ? BY_SLUG.get(slug.toLowerCase()) : undefined;
}

/** Ligas domésticas (no copas) de una región, o de todas. */
export function domesticLeagues(region?: Region) {
  return LEAGUES.filter((l) => !l.cup && (!region || l.region === region));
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
