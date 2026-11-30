import type { Match, MatchDetail, MatchOdds, StandingRow, TeamInfo } from "./types";

export interface TeamSearchResult extends TeamInfo {
  leagueId?: number;
}

/** Contrato que cumplen tanto la API real como el modo demostración. */
export interface FootballProvider {
  kind: "api-football" | "demo";
  liveMatches(): Promise<Match[]>;
  matchesByDate(date: string): Promise<Match[]>;
  matchDetail(id: number): Promise<MatchDetail | null>;
  matchOdds(match: Match): Promise<MatchOdds | null>;
  oddsByDate(date: string): Promise<MatchOdds[]>;
  standings(leagueId: number): Promise<StandingRow[]>;
  teamSeasonMatches(teamId: number, leagueId: number): Promise<Match[]>;
  team(teamId: number): Promise<TeamInfo | null>;
  teamLeague(teamId: number): Promise<number | null>;
  searchTeams(query: string): Promise<TeamSearchResult[]>;
}

export class ProviderError extends Error {}

export function phaseOf(short: string): Match["status"]["phase"] {
  if (["TBD", "NS"].includes(short)) return "upcoming";
  if (["1H", "HT", "2H", "ET", "BT", "P", "SUSP", "INT", "LIVE"].includes(short)) return "live";
  if (["FT", "AET", "PEN"].includes(short)) return "finished";
  return "other";
}
