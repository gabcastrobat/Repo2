import type { StandingRow } from "./football/types";

/**
 * Modelo de predicción tipo Poisson (Maher / Dixon-Coles simplificado).
 *  1. Fuerza de ataque y defensa de cada equipo, separada local/visitante, relativa al promedio de la liga.
 *  2. Goles esperados (λ) de cada equipo para este partido.
 *  3. Matriz de marcadores → 1X2, over/under, ambos marcan, marcadores exactos.
 *  4. En vivo: solo se proyecta el tiempo que falta y se suma al marcador actual.
 */

export interface LeagueBaseline {
  homeGoals: number; // goles promedio del local por partido
  awayGoals: number;
}

export interface TeamStrength {
  attackHome: number;
  defenceHome: number; // >1 = concede más que la media
  attackAway: number;
  defenceAway: number;
  played: number;
  form: number; // factor multiplicativo por racha (≈0.94–1.06)
}

const DEFAULT_BASE: LeagueBaseline = { homeGoals: 1.5, awayGoals: 1.2 };
const SHRINK = 4; // partidos "virtuales" de promedio de liga para muestras pequeñas

export function leagueBaseline(rows: StandingRow[]): LeagueBaseline {
  let hp = 0, hg = 0, ap = 0, ag = 0;
  for (const r of rows) {
    hp += r.home.played;
    hg += r.home.gf;
    ap += r.away.played;
    ag += r.away.gf;
  }
  if (hp < 10 || ap < 10) return DEFAULT_BASE;
  return { homeGoals: hg / hp, awayGoals: ag / ap };
}

/** Factor de forma a partir de "WWDLW". */
export function formFactor(form?: string | null): number {
  if (!form) return 1;
  const last = form.slice(-5).toUpperCase().split("");
  if (!last.length) return 1;
  const pts = last.reduce((s, c) => s + (c === "W" ? 3 : c === "D" ? 1 : 0), 0) / last.length;
  return 1 + (pts - 1.4) * 0.04;
}

function rate(goals: number, played: number, avg: number) {
  return (goals + SHRINK * avg) / (played + SHRINK);
}

export function strengthFromRow(row: StandingRow | undefined, base: LeagueBaseline): TeamStrength {
  if (!row) return { attackHome: 1, defenceHome: 1, attackAway: 1, defenceAway: 1, played: 0, form: 1 };
  return {
    attackHome: rate(row.home.gf, row.home.played, base.homeGoals) / base.homeGoals,
    defenceHome: rate(row.home.ga, row.home.played, base.awayGoals) / base.awayGoals,
    attackAway: rate(row.away.gf, row.away.played, base.awayGoals) / base.awayGoals,
    defenceAway: rate(row.away.ga, row.away.played, base.homeGoals) / base.homeGoals,
    played: row.all.played,
    form: formFactor(row.form),
  };
}

export function expectedGoals(home: TeamStrength, away: TeamStrength, base: LeagueBaseline, neutral = false) {
  const hb = neutral ? (base.homeGoals + base.awayGoals) / 2 : base.homeGoals;
  const ab = neutral ? (base.homeGoals + base.awayGoals) / 2 : base.awayGoals;
  return {
    home: clamp(home.attackHome * away.defenceAway * hb * home.form, 0.15, 5),
    away: clamp(away.attackAway * home.defenceHome * ab * away.form, 0.15, 5),
  };
}

export function poisson(k: number, lambda: number) {
  let p = Math.exp(-lambda);
  for (let i = 1; i <= k; i++) p *= lambda / i;
  return p;
}

const MAX_GOALS = 10;

export interface LiveState {
  home: number;
  away: number;
  minute: number;
  /** -1..1: dominio reciente (tiros a puerta, xG). Positivo = local. */
  momentum?: number;
}

export interface Prediction {
  lambdaHome: number; // goles esperados totales del partido (incluye los ya marcados en vivo)
  lambdaAway: number;
  home: number; // P(gana local)
  draw: number;
  away: number;
  over: Record<"0.5" | "1.5" | "2.5" | "3.5" | "4.5", number>;
  btts: number;
  homeCleanSheet: number;
  awayCleanSheet: number;
  topScores: { home: number; away: number; p: number }[];
  confidence: "alta" | "media" | "baja";
  confidenceScore: number;
  live: boolean;
}

export function predict(lambda: { home: number; away: number }, opts: { live?: LiveState | null; sample?: number } = {}): Prediction {
  const live = opts.live ?? null;
  let lh = lambda.home;
  let la = lambda.away;
  let baseH = 0;
  let baseA = 0;

  if (live) {
    const minute = clamp(live.minute, 0, 90);
    const remaining = Math.max(0.02, (90 - minute) / 90);
    const m = clamp(live.momentum ?? 0, -1, 1);
    lh = lh * remaining * (1 + 0.25 * m);
    la = la * remaining * (1 - 0.25 * m);
    baseH = live.home;
    baseA = live.away;
  }

  // matriz de goles ADICIONALES (o totales si no es en vivo)
  const ph = Array.from({ length: MAX_GOALS + 1 }, (_, k) => poisson(k, lh));
  const pa = Array.from({ length: MAX_GOALS + 1 }, (_, k) => poisson(k, la));

  let pHome = 0, pDraw = 0, pAway = 0, btts = 0, csH = 0, csA = 0;
  const over = { "0.5": 0, "1.5": 0, "2.5": 0, "3.5": 0, "4.5": 0 };
  const scores: { home: number; away: number; p: number }[] = [];
  let total = 0;

  for (let i = 0; i <= MAX_GOALS; i++) {
    for (let j = 0; j <= MAX_GOALS; j++) {
      const p = ph[i] * pa[j];
      total += p;
      const h = baseH + i;
      const a = baseA + j;
      if (h > a) pHome += p;
      else if (h === a) pDraw += p;
      else pAway += p;
      if (h > 0 && a > 0) btts += p;
      if (a === 0) csH += p;
      if (h === 0) csA += p;
      const g = h + a;
      if (g > 0.5) over["0.5"] += p;
      if (g > 1.5) over["1.5"] += p;
      if (g > 2.5) over["2.5"] += p;
      if (g > 3.5) over["3.5"] += p;
      if (g > 4.5) over["4.5"] += p;
      scores.push({ home: h, away: a, p });
    }
  }

  const n = (x: number) => x / total;
  const probs = [n(pHome), n(pDraw), n(pAway)];
  const top = Math.max(...probs);
  const sample = opts.sample ?? 10;
  // confianza: tamaño de muestra + qué tan claro es el favorito (en vivo, avanza con los minutos)
  const sampleScore = Math.min(1, sample / 12);
  const clarity = clamp((top - 0.36) / 0.4, 0, 1);
  const liveBoost = live ? clamp(live.minute / 90, 0, 1) * 0.3 : 0;
  const confidenceScore = clamp(0.45 * sampleScore + 0.55 * clarity + liveBoost, 0, 1);

  return {
    lambdaHome: baseH + lh,
    lambdaAway: baseA + la,
    home: probs[0],
    draw: probs[1],
    away: probs[2],
    over: {
      "0.5": n(over["0.5"]),
      "1.5": n(over["1.5"]),
      "2.5": n(over["2.5"]),
      "3.5": n(over["3.5"]),
      "4.5": n(over["4.5"]),
    },
    btts: n(btts),
    homeCleanSheet: n(csH),
    awayCleanSheet: n(csA),
    topScores: scores
      .sort((x, y) => y.p - x.p)
      .slice(0, 6)
      .map((s) => ({ ...s, p: n(s.p) })),
    confidence: confidenceScore >= 0.62 ? "alta" : confidenceScore >= 0.4 ? "media" : "baja",
    confidenceScore,
    live: !!live,
  };
}

function clamp(x: number, lo: number, hi: number) {
  return Math.min(hi, Math.max(lo, x));
}
