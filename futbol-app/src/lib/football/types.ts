export type Region = "europa" | "america";
export type Phase = "upcoming" | "live" | "finished" | "other";

export interface LeagueInfo {
  id: number;
  name: string;
  short: string;
  country: string;
  region: Region;
  /** "calendar" = temporada por año (Colombia, Brasil, MLS…); "split" = 2026/27 (Europa). */
  calendar: "calendar" | "split";
  cup?: boolean;
  /** Código de la liga en ESPN (p. ej. "eng.1"). */
  espn: string;
  /** Nivel de la liga (escala log de goles; Premier League = 0). Ver leagues.ts. */
  level: number;
}

export interface TeamRef {
  id: number;
  name: string;
  logo?: string | null;
}

export interface Match {
  id: number;
  date: string; // ISO
  timestamp: number; // segundos
  status: { short: string; long: string; phase: Phase; elapsed: number | null };
  league: { id: number; name: string; country: string; logo?: string | null; round?: string | null; season: number };
  home: TeamRef;
  away: TeamRef;
  goals: { home: number | null; away: number | null };
  halftime?: { home: number | null; away: number | null };
  /** Marcador a los 90' cuando hubo prórroga (los mercados 1X2 y de goles se pagan a 90'). */
  regular?: { home: number; away: number } | null;
  venue?: string | null;
  referee?: string | null;
}

export interface StatRow {
  type: string;
  home: number | null;
  away: number | null;
  /** true si el valor original era porcentaje ("55%"). */
  percent?: boolean;
}

export interface MatchEvent {
  minute: number;
  extra?: number | null;
  side: "home" | "away";
  type: string; // Goal | Card | subst | Var
  detail: string;
  player?: string | null;
  assist?: string | null;
}

export interface MatchDetail {
  match: Match;
  stats: StatRow[];
  events: MatchEvent[];
  /** Cuotas de cierre (las últimas antes del inicio), en partidos en vivo o terminados. */
  closingOdds?: MatchOdds | null;
}

export interface OddValue {
  label: string; // "Home", "Over 2.5", "Yes", "Home -0.5"...
  odd: number;
  /** cuota de apertura, si la fuente la da (sirve para ver cómo se movió el mercado) */
  open?: number | null;
}

export interface OddsMarket {
  id: number;
  name: string;
  values: OddValue[];
}

export interface BookmakerOdds {
  id: number;
  name: string;
  markets: OddsMarket[];
}

export interface MatchOdds {
  fixtureId: number;
  updatedAt?: string | null;
  live?: boolean;
  bookmakers: BookmakerOdds[];
}

export interface Split {
  played: number;
  win: number;
  draw: number;
  lose: number;
  gf: number;
  ga: number;
}

export interface StandingRow {
  rank: number;
  team: TeamRef;
  points: number;
  goalsDiff: number;
  form?: string | null; // "WWDLW": últimos 5, en orden cronológico (el más reciente al final)
  description?: string | null;
  group?: string | null;
  all: Split;
  home: Split;
  away: Split;
}

export interface TeamInfo extends TeamRef {
  country?: string | null;
  founded?: number | null;
  venue?: string | null;
}
