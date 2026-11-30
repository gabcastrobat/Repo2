import { football } from "./football";
import { leagueById } from "./football/leagues";
import type { Match, MatchDetail, StandingRow, StatRow } from "./football/types";
import { type LiveState, type Prediction, expectedGoals, leagueBaseline, predict, strengthFromRow } from "./predict";

export interface MatchPrediction {
  prediction: Prediction;
  homeRow?: StandingRow;
  awayRow?: StandingRow;
  notes: string[];
}

function stat(stats: StatRow[], ...names: string[]) {
  const s = stats.find((x) => names.some((n) => x.type.toLowerCase() === n.toLowerCase()));
  return s ? { home: s.home ?? 0, away: s.away ?? 0 } : null;
}

/** Dominio en vivo a partir de tiros a puerta y xG (−1..1). */
export function momentumFrom(stats: StatRow[]): number {
  const sot = stat(stats, "Shots on Goal");
  const xg = stat(stats, "expected_goals");
  let m = 0, w = 0;
  if (sot) { m += (sot.home - sot.away) / (sot.home + sot.away + 2); w++; }
  if (xg) { m += (xg.home - xg.away) / (xg.home + xg.away + 0.6); w++; }
  return w ? m / w : 0;
}

export function liveStateOf(match: Match, stats: StatRow[] = []): LiveState | null {
  if (match.status.phase !== "live") return null;
  const minute = match.status.short === "HT" ? 45 : (match.status.elapsed ?? 0);
  const red = stat(stats, "Red Cards");
  let momentum = momentumFrom(stats);
  if (red) momentum += 0.35 * (red.away - red.home); // jugar con uno más pesa
  return { home: match.goals.home ?? 0, away: match.goals.away ?? 0, minute, momentum };
}

export function predictFromStandings(match: Match, rows: StandingRow[], stats: StatRow[] = []): MatchPrediction {
  const base = leagueBaseline(rows);
  const homeRow = rows.find((r) => r.team.id === match.home.id);
  const awayRow = rows.find((r) => r.team.id === match.away.id);
  const hs = strengthFromRow(homeRow, base);
  const as = strengthFromRow(awayRow, base);
  const lambda = expectedGoals(hs, as, base);
  const prediction = predict(lambda, { live: liveStateOf(match, stats), sample: Math.min(hs.played, as.played) });

  const notes: string[] = [];
  if (!homeRow || !awayRow) notes.push("Uno de los equipos no tiene datos en la tabla de esta competición: se usa el promedio de la liga.");
  if (leagueById(match.league.id)?.cup) notes.push("Competición de copa: las fuerzas se calculan con pocos partidos.");
  if (prediction.live) notes.push("Predicción en vivo: proyecta solo el tiempo restante sobre el marcador actual.");
  return { prediction, homeRow, awayRow, notes };
}

export async function predictMatch(match: Match, detail?: MatchDetail | null): Promise<MatchPrediction> {
  const rows = await football().standings(match.league.id).catch(() => [] as StandingRow[]);
  return predictFromStandings(match, rows, detail?.stats ?? []);
}
