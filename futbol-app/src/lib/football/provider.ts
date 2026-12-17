import type { Match, MatchDetail, MatchOdds, StandingRow, TeamInfo } from "./types";

export interface TeamSearchResult extends TeamInfo {
  leagueId?: number;
}

/** Contrato que cumplen tanto la API real como el modo demostración. */
export interface FootballProvider {
  kind: "espn" | "api-football" | "demo";
  liveMatches(): Promise<Match[]>;
  matchesByDate(date: string): Promise<Match[]>;
  matchDetail(id: number): Promise<MatchDetail | null>;
  matchOdds(match: Match): Promise<MatchOdds | null>;
  oddsByDate(date: string): Promise<MatchOdds[]>;
  standings(leagueId: number): Promise<StandingRow[]>;
  teamSeasonMatches(teamId: number, leagueId: number): Promise<Match[]>;
  /** Partidos terminados de la liga en los últimos ~12 meses: base del modelo de predicción. */
  leagueResults(leagueId: number): Promise<Match[]>;
  team(teamId: number): Promise<TeamInfo | null>;
  teamLeague(teamId: number): Promise<number | null>;
  searchTeams(query: string): Promise<TeamSearchResult[]>;
}

export class ProviderError extends Error {}

/** El plan contratado de la API no incluye estos datos (p. ej. plan gratis sin la temporada actual). */
export class PlanError extends ProviderError {
  /** Rango de temporadas permitido, si la API lo indica ("try from 2022 to 2024"). */
  range?: [number, number];
  constructor(message: string, range?: [number, number]) {
    super(message);
    this.name = "PlanError";
    this.range = range;
  }
}

export function isPlanError(e: unknown): e is PlanError {
  return e instanceof Error && e.name === "PlanError";
}

export function planMessage(e: PlanError) {
  const range = e.range ? ` (solo temporadas ${e.range[0]}–${e.range[1]})` : "";
  return `Tu plan gratis de API-Football no incluye estos datos${range}. Los partidos de hoy y en vivo requieren un plan pago de API-Football; mientras tanto, Estadísticas, Reportes y Análisis usan la última temporada disponible.`;
}

export function phaseOf(short: string): Match["status"]["phase"] {
  if (["TBD", "NS"].includes(short)) return "upcoming";
  if (["1H", "HT", "2H", "ET", "BT", "P", "SUSP", "INT", "LIVE"].includes(short)) return "live";
  if (["FT", "AET", "PEN"].includes(short)) return "finished";
  return "other";
}
