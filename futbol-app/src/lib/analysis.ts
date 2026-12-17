import { football } from "./football";
import { domesticLeagues, leagueById } from "./football/leagues";
import type { LeagueInfo, Match, MatchDetail, MatchOdds, StandingRow, StatRow } from "./football/types";
import { marketView } from "./markets";
import {
  DEFAULT_BASE,
  type LeagueBaseline,
  type LiveState,
  type Prediction,
  type TeamRating,
  blendWithMarket,
  expectedGoals,
  leagueBaseline,
  predict,
  ratingFromRow,
  ratingsFromResults,
  unknownRating,
} from "./predict";

export interface MatchPrediction {
  prediction: Prediction;
  homeRow?: StandingRow;
  awayRow?: StandingRow;
  /** Por qué el modelo ve el partido así, en lenguaje natural. */
  keys: string[];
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

// ---------- ratings por liga (con memo corto: el cálculo es barato pero se repite mucho) ----------

export interface LeagueModel {
  league: LeagueInfo;
  base: LeagueBaseline;
  teams: Map<number, TeamRating>;
  rows: StandingRow[];
}

const memo = new Map<number, { at: number; p: Promise<LeagueModel> }>();
const MEMO_MS = 5 * 60 * 1000;

export function leagueModel(leagueId: number): Promise<LeagueModel> | null {
  const league = leagueById(leagueId);
  if (!league) return null;
  const hit = memo.get(leagueId);
  if (hit && Date.now() - hit.at < MEMO_MS) return hit.p;
  const p = (async (): Promise<LeagueModel> => {
    const [results, rows] = await Promise.all([
      football().leagueResults(leagueId).catch(() => [] as Match[]),
      football().standings(leagueId).catch(() => [] as StandingRow[]),
    ]);
    const fit = ratingsFromResults(results, league.level);
    if (fit.teams.size) return { league, base: fit.base, teams: fit.teams, rows };
    // sin resultados (p. ej. plan de la API): desde la tabla
    const base = leagueBaseline(rows);
    return { league, base, rows, teams: new Map(rows.map((r) => [r.team.id, ratingFromRow(r, base, league.level)])) };
  })();
  memo.set(leagueId, { at: Date.now(), p });
  p.catch(() => memo.delete(leagueId));
  return p;
}

/** Rating de un equipo buscando su liga doméstica (para copas y cruces entre ligas). */
async function domesticRating(teamId: number, region: LeagueInfo["region"]): Promise<{ rating: TeamRating; model: LeagueModel } | null> {
  const models = await Promise.all(domesticLeagues(region).map((l) => leagueModel(l.id)?.catch(() => null) ?? null));
  for (const m of models) {
    const r = m?.teams.get(teamId);
    if (m && r) return { rating: r, model: m };
  }
  return null;
}

const pctTxt = (x: number) => `${Math.round(x * 100)}%`;
const f1 = (x: number) => x.toFixed(1).replace(".", ",");

function strengthText(name: string, r: TeamRating) {
  if (!r.known) return null;
  const atk = Math.exp(r.attack) - 1, def = Math.exp(r.defence) - 1;
  const a = Math.abs(atk) < 0.08 ? "ataque en la media" : atk > 0 ? `marca ${pctTxt(atk)} más` : `marca ${pctTxt(-atk)} menos`;
  const d = Math.abs(def) < 0.08 ? "defensa en la media" : def < 0 ? `recibe ${pctTxt(-def)} menos` : `recibe ${pctTxt(def)} más`;
  return `${name}: ${a} y ${d} que el promedio de su liga (ajustado por rival).`;
}

function rowText(name: string, row?: StandingRow) {
  if (!row || !row.all.played) return null;
  const ppg = row.points / row.all.played;
  const gd = row.goalsDiff > 0 ? `+${row.goalsDiff}` : String(row.goalsDiff);
  return `${name}: ${row.rank}º${row.group ? ` (${row.group})` : ""} con ${row.points} pts en ${row.all.played} PJ (${f1(ppg)} por partido), diferencia ${gd}.`;
}

function formText(name: string, r: TeamRating) {
  if (!r.last || r.last.length < 3) return null;
  const w = r.last.split("").filter((c) => c === "W").length;
  const l = r.last.split("").filter((c) => c === "L").length;
  if (w >= 4) return `${name} llega en racha: ${w} victorias en sus últimos ${r.last.length} (${r.last}).`;
  if (l >= 3) return `${name} llega mal: ${l} derrotas en sus últimos ${r.last.length} (${r.last}).`;
  return null;
}

export interface PredictInput {
  match: Match;
  home: TeamRating;
  away: TeamRating;
  base: LeagueBaseline;
  homeRow?: StandingRow;
  awayRow?: StandingRow;
  homeLeague?: LeagueInfo;
  awayLeague?: LeagueInfo;
  stats?: StatRow[];
  /** Cuotas del partido: si hay 1X2 pre-partido, se combinan con el modelo. */
  odds?: MatchOdds | null;
}

/** Predicción + explicación a partir de ratings ya calculados. */
export function buildPrediction(input: PredictInput): MatchPrediction {
  const { match, home, away, base, homeRow, awayRow, homeLeague, awayLeague } = input;
  const lambda = expectedGoals(home, away, base);
  const cross = home.level !== away.level;
  const unknown = !home.known || !away.known;
  const opts = {
    live: liveStateOf(match, input.stats ?? []),
    sample: Math.min(home.played, away.played),
    uncertainty: (unknown ? 0.6 : 0) + (cross ? 0.3 : 0),
  };
  const market = opts.live ? null : marketView(input.odds);
  const prediction = market ? blendWithMarket(lambda, market, opts) : predict(lambda, opts);

  const keys: string[] = [];
  const hn = match.home.name, an = match.away.name;
  for (const t of [rowText(hn, homeRow), rowText(an, awayRow)]) if (t) keys.push(t);
  if (cross && homeLeague && awayLeague) {
    const [strong, weak, sl, wl] = home.level > away.level ? [hn, an, homeLeague, awayLeague] : [an, hn, awayLeague, homeLeague];
    keys.push(`${strong} compite en una liga de más nivel (${sl.short} vs ${wl.short}): el modelo le da ventaja aunque ${weak} venga bien en su torneo.`);
  }
  for (const t of [strengthText(hn, home), strengthText(an, away)]) if (t) keys.push(t);
  const homeAdv = Math.exp(Math.min(0.22, Math.max(0.04, Math.log(base.homeGoals / base.awayGoals) / 2))) - 1;
  if (!prediction.live) keys.push(`Localía: en esta liga el local marca ~${pctTxt(homeAdv)} más de lo normal.`);
  for (const t of [formText(hn, home), formText(an, away)]) if (t) keys.push(t);
  const b = prediction.blend;
  if (b) {
    const fav = b.market.home >= b.market.away ? { n: hn, m: b.market.home, s: b.model.home } : { n: an, m: b.market.away, s: b.model.away };
    keys.push(`Mercado (${b.source}, sin margen): ${fav.n} ${pctTxt(fav.m)}; la estadística sola le da ${pctTxt(fav.s)}. Se combinan ${Math.round(b.weight * 100)}% mercado y ${Math.round((1 - b.weight) * 100)}% estadística.`);
    const gap = Math.max(Math.abs(b.market.home - b.model.home), Math.abs(b.market.away - b.model.away));
    if (gap >= 0.15) keys.push("Modelo y mercado difieren mucho: suele haber algo que los resultados no muestran (plantilla, lesiones, rotaciones, motivación). Cautela con este partido.");
  }

  const notes: string[] = [];
  if (!home.known || !away.known) {
    const who = [!home.known && hn, !away.known && an].filter(Boolean).join(" y ");
    notes.push(`Sin datos recientes de ${who} en las ligas que sigue la app: se asume un equipo promedio de ese nivel. Tómalo con cautela.`);
  }
  if (cross) notes.push("Cruce entre ligas: la comparación de nivel es una estimación (coeficientes de liga), la confianza baja.");
  if (prediction.live) notes.push("Predicción en vivo: proyecta solo el tiempo restante sobre el marcador actual.");
  if (!prediction.blend && !prediction.live) notes.push("Sin cuotas para este partido: probabilidades solo del modelo estadístico.");
  return { prediction, homeRow, awayRow, keys, notes };
}

/** Predicción usando solo la tabla de la competición (sin llamadas extra). */
export function predictFromStandings(match: Match, rows: StandingRow[], stats: StatRow[] = []): MatchPrediction {
  const league = leagueById(match.league.id);
  const level = league?.level ?? 0;
  const base = leagueBaseline(rows);
  const homeRow = rows.find((r) => r.team.id === match.home.id);
  const awayRow = rows.find((r) => r.team.id === match.away.id);
  return buildPrediction({ match, base, homeRow, awayRow, stats, home: ratingFromRow(homeRow, base, level), away: ratingFromRow(awayRow, base, level), homeLeague: league, awayLeague: league });
}

/** Predicción completa: ratings por resultados y, en copas, la liga doméstica de cada equipo. */
export async function predictMatch(match: Match, detail?: MatchDetail | null, odds?: MatchOdds | null): Promise<MatchPrediction> {
  const comp = leagueById(match.league.id);
  const stats = detail?.stats ?? [];
  const compModel = comp ? await leagueModel(comp.id)?.catch(() => null) : null;
  const rows = compModel?.rows ?? [];
  const homeRow = rows.find((r) => r.team.id === match.home.id);
  const awayRow = rows.find((r) => r.team.id === match.away.id);

  if (comp && !comp.cup && compModel) {
    const home = compModel.teams.get(match.home.id) ?? unknownRating(comp.level);
    const away = compModel.teams.get(match.away.id) ?? unknownRating(comp.level);
    return buildPrediction({ match, home, away, base: compModel.base, homeRow, awayRow, homeLeague: comp, awayLeague: comp, stats, odds });
  }

  // copa o competición desconocida: cada equipo con su liga doméstica
  const region = comp?.region;
  const [h, a] = await Promise.all([domesticRating(match.home.id, region ?? "europa"), domesticRating(match.away.id, region ?? "europa")]);
  const [h2, a2] = region ? [h, a] : await Promise.all([h ?? domesticRating(match.home.id, "america"), a ?? domesticRating(match.away.id, "america")]);
  const fallbackLevel = comp?.level ?? -0.5;
  const home = h2?.rating ?? unknownRating(fallbackLevel);
  const away = a2?.rating ?? unknownRating(fallbackLevel);
  const bases = [h2?.model.base, a2?.model.base].filter(Boolean) as LeagueBaseline[];
  const base = bases.length
    ? { homeGoals: bases.reduce((s, b) => s + b.homeGoals, 0) / bases.length, awayGoals: bases.reduce((s, b) => s + b.awayGoals, 0) / bases.length }
    : DEFAULT_BASE;
  return buildPrediction({
    match,
    home,
    away,
    base,
    homeRow: homeRow ?? h2?.model.rows.find((r) => r.team.id === match.home.id),
    awayRow: awayRow ?? a2?.model.rows.find((r) => r.team.id === match.away.id),
    homeLeague: h2?.model.league,
    awayLeague: a2?.model.league,
    stats,
    odds,
  });
}
