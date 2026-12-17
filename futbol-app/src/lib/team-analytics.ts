import type { Match, Split, StandingRow } from "./football/types";

export type Result = "W" | "D" | "L";

export interface TeamAggregates {
  played: number;
  win: number;
  draw: number;
  lose: number;
  gf: number;
  ga: number;
  gfAvg: number;
  gaAvg: number;
  ppg: number;
  cleanSheetPct: number;
  failedToScorePct: number;
  over15Pct: number;
  over25Pct: number;
  over35Pct: number;
  bttsPct: number;
  firstHalfGoalsPct: number | null; // % de sus goles marcados antes del descanso
  home: Split;
  away: Split;
  form: Result[]; // más reciente primero
  streak: { result: Result; count: number } | null;
  unbeaten: number;
  biggestWin: Match | null;
  biggestLoss: Match | null;
  recent: Match[]; // terminados, más reciente primero
  upcoming: Match[]; // próximos, más cercano primero
}

const emptySplit = (): Split => ({ played: 0, win: 0, draw: 0, lose: 0, gf: 0, ga: 0 });

export function resultFor(m: Match, teamId: number): Result | null {
  if (m.goals.home === null || m.goals.away === null) return null;
  const isHome = m.home.id === teamId;
  const gf = isHome ? m.goals.home : m.goals.away;
  const ga = isHome ? m.goals.away : m.goals.home;
  return gf > ga ? "W" : gf === ga ? "D" : "L";
}

export function teamAggregates(teamId: number, matches: Match[]): TeamAggregates {
  const finished = matches.filter((m) => m.status.phase === "finished").sort((a, b) => b.timestamp - a.timestamp);
  const upcoming = matches.filter((m) => m.status.phase === "upcoming" || m.status.phase === "live").sort((a, b) => a.timestamp - b.timestamp);

  const home = emptySplit();
  const away = emptySplit();
  let cs = 0, fts = 0, o15 = 0, o25 = 0, o35 = 0, btts = 0, htGoals = 0, htKnown = 0, goalsWithHt = 0;
  let biggestWin: Match | null = null, biggestLoss: Match | null = null, bwDiff = 0, blDiff = 0;
  const form: Result[] = [];

  for (const m of finished) {
    const isHome = m.home.id === teamId;
    const gf = (isHome ? m.goals.home : m.goals.away) ?? 0;
    const ga = (isHome ? m.goals.away : m.goals.home) ?? 0;
    const s = isHome ? home : away;
    s.played++;
    s.gf += gf;
    s.ga += ga;
    const r: Result = gf > ga ? "W" : gf === ga ? "D" : "L";
    if (r === "W") s.win++;
    else if (r === "D") s.draw++;
    else s.lose++;
    form.push(r);
    if (ga === 0) cs++;
    if (gf === 0) fts++;
    const tot = gf + ga;
    if (tot > 1.5) o15++;
    if (tot > 2.5) o25++;
    if (tot > 3.5) o35++;
    if (gf > 0 && ga > 0) btts++;
    const ht = m.halftime;
    if (ht && ht.home !== null && ht.away !== null) {
      htKnown++;
      htGoals += (isHome ? ht.home : ht.away) ?? 0;
      goalsWithHt += gf;
    }
    if (gf - ga > bwDiff) { bwDiff = gf - ga; biggestWin = m; }
    if (ga - gf > blDiff) { blDiff = ga - gf; biggestLoss = m; }
  }

  const played = finished.length;
  const pct = (x: number) => (played ? x / played : 0);
  const win = home.win + away.win;
  const draw = home.draw + away.draw;
  const gf = home.gf + away.gf;
  const ga = home.ga + away.ga;

  let streak: TeamAggregates["streak"] = null;
  if (form.length) {
    let c = 1;
    while (c < form.length && form[c] === form[0]) c++;
    streak = { result: form[0], count: c };
  }
  let unbeaten = 0;
  while (unbeaten < form.length && form[unbeaten] !== "L") unbeaten++;

  return {
    played,
    win,
    draw,
    lose: home.lose + away.lose,
    gf,
    ga,
    gfAvg: played ? gf / played : 0,
    gaAvg: played ? ga / played : 0,
    ppg: played ? (win * 3 + draw) / played : 0,
    cleanSheetPct: pct(cs),
    failedToScorePct: pct(fts),
    over15Pct: pct(o15),
    over25Pct: pct(o25),
    over35Pct: pct(o35),
    bttsPct: pct(btts),
    firstHalfGoalsPct: htKnown && goalsWithHt ? htGoals / goalsWithHt : null,
    home,
    away,
    form: form.slice(0, 5),
    streak,
    unbeaten,
    biggestWin,
    biggestLoss,
    recent: finished,
    upcoming,
  };
}

export interface LeagueContext {
  avgGoalsPerTeam: number;
  homeWinPct: number;
  drawPct: number;
  awayWinPct: number;
  avgGoalsPerMatch: number;
}

export function leagueContext(rows: StandingRow[]): LeagueContext {
  let games = 0, goals = 0, hw = 0, d = 0, aw = 0;
  for (const r of rows) {
    games += r.home.played; // cada partido cuenta una vez desde el local
    goals += r.home.gf + r.home.ga;
    hw += r.home.win;
    d += r.home.draw;
    aw += r.home.lose;
  }
  return {
    avgGoalsPerTeam: games ? goals / games / 2 : 1.35,
    avgGoalsPerMatch: games ? goals / games : 2.7,
    homeWinPct: games ? hw / games : 0.45,
    drawPct: games ? d / games : 0.27,
    awayWinPct: games ? aw / games : 0.28,
  };
}

/** Índices 0-100 (50 = promedio de la liga). */
export function ratings(agg: TeamAggregates, ctx: LeagueContext) {
  const scale = (ratio: number) => Math.round(Math.max(5, Math.min(99, 50 * ratio)));
  return {
    attack: scale(agg.gfAvg / (ctx.avgGoalsPerTeam || 1)),
    defence: scale((ctx.avgGoalsPerTeam || 1) / Math.max(agg.gaAvg, 0.2)),
    form: Math.round((agg.form.reduce((s, r) => s + (r === "W" ? 3 : r === "D" ? 1 : 0), 0) / Math.max(1, agg.form.length * 3)) * 100),
    home: agg.home.played ? Math.round(((agg.home.win * 3 + agg.home.draw) / (agg.home.played * 3)) * 100) : 0,
    away: agg.away.played ? Math.round(((agg.away.win * 3 + agg.away.draw) / (agg.away.played * 3)) * 100) : 0,
  };
}

const p = (x: number) => `${Math.round(x * 100)}%`;
const f1 = (x: number) => x.toFixed(1).replace(".", ",");

const norm = (s: string) =>
  s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\b(fc|cf|cd|sc|ac|afc|club|de|deportivo)\b/g, "").replace(/[^a-z0-9]+/g, " ").trim();

/** ¿Es el mismo equipo con nombres de fuentes distintas? ("Atlético Nacional" ≈ "Atletico Nacional"). */
export function sameTeam(a: string, b: string) {
  const x = norm(a), y = norm(b);
  return !!x && !!y && (x === y || x.includes(y) || y.includes(x));
}

/** Lectura de la posición en la tabla (misma fase/grupo). */
export function tableInsight(name: string, row: StandingRow | undefined, rows: StandingRow[]): string | null {
  if (!row || !row.all.played) return null;
  const group = rows.filter((r) => (r.group ?? null) === (row.group ?? null)).sort((a, b) => a.rank - b.rank);
  const leader = group[0];
  const second = group[1];
  const where = row.group ? ` (${row.group})` : "";
  if (leader && leader.team.id === row.team.id) {
    const gap = second ? row.points - second.points : 0;
    return `${name} es líder${where} con ${row.points} pts${second ? `, ${gap === 0 ? "igualado con" : `${gap} por encima de`} ${second.team.name}` : ""}.`;
  }
  if (leader) {
    const gap = leader.points - row.points;
    return `${name} va ${row.rank}º de ${group.length}${where} con ${row.points} pts, a ${gap} del líder (${leader.team.name}).`;
  }
  return null;
}

/** Fortalezas, debilidades y tendencias en lenguaje natural. */
export function teamInsights(name: string, agg: TeamAggregates, ctx: LeagueContext, table?: { row?: StandingRow; rows: StandingRow[] }) {
  const strengths: string[] = [];
  const weaknesses: string[] = [];
  const trends: string[] = [];
  const pos = table ? tableInsight(name, table.row, table.rows) : null;
  if (pos) trends.push(pos);
  if (agg.played < 3) return { strengths, weaknesses, trends: [...trends, `Aún hay pocos partidos de ${name} esta temporada para sacar conclusiones.`] };

  const atk = agg.gfAvg / (ctx.avgGoalsPerTeam || 1);
  const def = agg.gaAvg / (ctx.avgGoalsPerTeam || 1);
  if (atk >= 1.2) strengths.push(`Ataque por encima de la media: ${f1(agg.gfAvg)} goles por partido.`);
  if (atk <= 0.8) weaknesses.push(`Le cuesta marcar: ${f1(agg.gfAvg)} goles por partido y no anota en el ${p(agg.failedToScorePct)}.`);
  if (def <= 0.8) strengths.push(`Defensa sólida: recibe ${f1(agg.gaAvg)} por partido, valla invicta en el ${p(agg.cleanSheetPct)}.`);
  if (def >= 1.2) weaknesses.push(`Defensa frágil: concede ${f1(agg.gaAvg)} goles por partido.`);

  const hp = agg.home.played ? (agg.home.win * 3 + agg.home.draw) / agg.home.played : 0;
  const ap = agg.away.played ? (agg.away.win * 3 + agg.away.draw) / agg.away.played : 0;
  if (agg.home.played >= 2 && hp - ap >= 0.8) trends.push(`Mucho más fuerte de local (${f1(hp)} pts/partido) que de visitante (${f1(ap)}).`);
  if (agg.away.played >= 2 && ap >= 1.8) strengths.push(`Rinde bien fuera de casa: ${f1(ap)} puntos por partido de visitante.`);
  if (agg.away.played >= 2 && ap <= 0.6) weaknesses.push(`Sufre de visitante: apenas ${f1(ap)} puntos por partido.`);

  if (agg.over25Pct >= 0.6) trends.push(`Partidos con goles: el ${p(agg.over25Pct)} terminó con más de 2.5.`);
  if (agg.over25Pct <= 0.35) trends.push(`Partidos cerrados: solo el ${p(agg.over25Pct)} superó los 2.5 goles.`);
  if (agg.bttsPct >= 0.6) trends.push(`Ambos marcan en el ${p(agg.bttsPct)} de sus partidos.`);
  if (agg.streak && agg.streak.count >= 3) {
    const word = agg.streak.result === "W" ? "victorias" : agg.streak.result === "D" ? "empates" : "derrotas";
    (agg.streak.result === "L" ? weaknesses : agg.streak.result === "W" ? strengths : trends).push(`Racha de ${agg.streak.count} ${word} seguidas.`);
  }
  if (agg.unbeaten >= 5) strengths.push(`${agg.unbeaten} partidos sin perder.`);
  if (agg.form.length >= 5 && agg.played >= 8) {
    const recentPpg = agg.form.reduce((s, r) => s + (r === "W" ? 3 : r === "D" ? 1 : 0), 0) / agg.form.length;
    if (recentPpg - agg.ppg >= 0.7) trends.push(`En alza: ${f1(recentPpg)} pts/partido en los últimos 5, frente a ${f1(agg.ppg)} en la temporada.`);
    if (agg.ppg - recentPpg >= 0.7) trends.push(`A la baja: ${f1(recentPpg)} pts/partido en los últimos 5, frente a ${f1(agg.ppg)} en la temporada.`);
  }
  if (agg.firstHalfGoalsPct !== null && agg.gf >= 6) {
    if (agg.firstHalfGoalsPct >= 0.55) trends.push(`Sale fuerte: el ${p(agg.firstHalfGoalsPct)} de sus goles llega en el primer tiempo.`);
    if (agg.firstHalfGoalsPct <= 0.35) trends.push(`Equipo de segundos tiempos: el ${p(1 - agg.firstHalfGoalsPct)} de sus goles llega tras el descanso.`);
  }
  if (!strengths.length && !weaknesses.length) trends.push(`Rendimiento en la media de su liga (${f1(agg.ppg)} pts/partido).`);
  return { strengths, weaknesses, trends };
}
