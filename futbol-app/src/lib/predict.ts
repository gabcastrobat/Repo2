import type { Match, StandingRow } from "./football/types";

/**
 * Modelo de predicción (Poisson con ratings ajustados por rival, estilo Maher / Dixon-Coles).
 *
 *  1. Rating de cada equipo a partir de sus resultados de los últimos ~12 meses en su liga:
 *     ataque y defensa en escala logarítmica, AJUSTADOS POR EL RIVAL (golear al colista vale menos
 *     que golear al líder), con más peso a lo reciente (vida media de 120 días) y encogidos hacia
 *     la media cuando hay pocos partidos. Sin datos de resultados, se usa la tabla.
 *  2. Nivel de liga (leagues.ts) para comparar equipos de ligas distintas (copas, amistosos).
 *  3. Goles esperados (λ) = media de la liga × ataque × defensa rival × localía × nivel × racha.
 *  4. Matriz de marcadores (con corrección Dixon-Coles para 0-0, 1-0, 0-1, 1-1) → 1X2, goles, ambos marcan.
 *     El parámetro de esa corrección (ρ) se ajusta por liga: hay ligas mucho más empatadoras que otras.
 *  5. En vivo: se proyecta solo el tiempo que falta (en el 2º tiempo se marcan más goles que en el 1º),
 *     con el dominio reciente y las expulsiones, y se suma al marcador actual.
 */

export interface LeagueBaseline {
  homeGoals: number; // goles promedio del local por partido
  awayGoals: number;
  /** corrección Dixon-Coles ajustada a la liga (más negativo = más 0-0 y 1-1) */
  rho?: number;
}

export interface TeamRating {
  /** log: >0 marca más que la media de su liga */
  attack: number;
  /** log: >0 recibe MÁS que la media (peor defensa) */
  defence: number;
  /** nivel de su liga (log, Premier = 0) */
  level: number;
  /** partidos efectivos en la muestra (ponderados por antigüedad) */
  played: number;
  /** ajuste log por racha de los últimos 5 (≈ ±0.04) */
  form: number;
  /** últimos resultados, el más reciente al final */
  last: string;
  known: boolean;
}

export const DEFAULT_BASE: LeagueBaseline = { homeGoals: 1.45, awayGoals: 1.15 };
const PRIOR_GOALS = 8; // goles "virtuales" en la media de la liga: encoge muestras pequeñas (calibrado contra cuotas reales)
const PROMOTED_PRIOR = 0.15; // recién ascendidos: arrancan ~15% peor en ataque y defensa
const HALF_LIFE_DAYS = 120;
const FORM_WEIGHT = 0.025;
export const DC_RHO = -0.08; // corrección de marcadores bajos por defecto (más empates 0-0 y 1-1, realista)
const RHO_MIN = -0.2, RHO_MAX = 0.1;
const RHO_PRIOR_SD = 0.05; // encoge ρ hacia DC_RHO cuando hay pocos partidos

/**
 * Peso de los goles que quedan (intensidad creciente: en el 2º tiempo se marca ~55% de los goles).
 * Intensidad ∝ 1 + t/180 → fracción restante desde el minuto m.
 */
export function remainingShare(minute: number) {
  const m = clamp(minute, 0, 90);
  return ((90 - m) + (90 * 90 - m * m) / 360) / 112.5;
}

/**
 * Efecto de jugar con uno menos, por expulsión (multiplica los goles esperados del resto del partido).
 * Estimación conservadora; se recalibra con el seguimiento de predicciones (pestaña Rendimiento).
 */
export const RED_CARD = { own: 0.72, rival: 1.25 };

export function unknownRating(level: number): TeamRating {
  return { attack: 0, defence: 0, level, played: 0, form: 0, last: "", known: false };
}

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

/** Ajuste por racha a partir de "WWDLW" (orden cronológico: el más reciente al final). */
export function formFactor(form?: string | null): number {
  if (!form) return 0;
  const last = form.slice(-5).toUpperCase().split("").filter((c) => "WDL".includes(c));
  if (!last.length) return 0;
  const ppg = last.reduce((s, c) => s + (c === "W" ? 3 : c === "D" ? 1 : 0), 0) / last.length;
  return (ppg - 1.4) * FORM_WEIGHT;
}

/**
 * Ratings ajustados por rival a partir de resultados (una liga).
 * Ajuste iterativo: ataque_i = goles marcados / goles que "debería" marcar contra esos rivales.
 */
export function ratingsFromResults(
  matches: Match[],
  level = 0,
  now = Date.now(),
  opts: { prior?: number; promoted?: number } = {},
): { base: LeagueBaseline; teams: Map<number, TeamRating> } {
  const PRIOR = opts.prior ?? PRIOR_GOALS;
  const PROMOTED = opts.promoted ?? PROMOTED_PRIOR;
  const games = matches
    .filter((m) => m.status.phase === "finished" && m.goals.home !== null && m.goals.away !== null)
    .map((m) => {
      // Con prórroga el marcador final incluye 30' extra: se usa el de los 90' si se conoce; si no, pesa la mitad.
      const extra = m.status.short === "AET" || m.status.short === "PEN";
      const reg = extra ? m.regular : null;
      return {
        h: m.home.id,
        a: m.away.id,
        gh: reg ? reg.home : (m.goals.home as number),
        ga: reg ? reg.away : (m.goals.away as number),
        w: Math.pow(0.5, Math.max(0, now / 1000 - m.timestamp) / 86400 / HALF_LIFE_DAYS) * (extra && !reg ? 0.5 : 1),
        t: m.timestamp,
      };
    });
  const teams = new Map<number, TeamRating>();
  if (games.length < 10) return { base: DEFAULT_BASE, teams };

  let W = 0, HG = 0, AG = 0;
  for (const g of games) {
    W += g.w;
    HG += g.w * g.gh;
    AG += g.w * g.ga;
  }
  const base: LeagueBaseline = { homeGoals: HG / W, awayGoals: AG / W };

  const ids = [...new Set(games.flatMap((g) => [g.h, g.a]))];
  const atk = new Map(ids.map((id) => [id, 0]));
  const def = new Map(ids.map((id) => [id, 0]));

  // Recién ascendidos: aparecen mucho después que el resto (no jugaron la temporada pasada en la liga).
  // Su punto de partida es algo peor que la media: históricamente suelen terminar en la parte baja.
  const first = new Map<number, number>();
  for (const g of games) for (const id of [g.h, g.a]) first.set(id, Math.min(first.get(id) ?? Infinity, g.t));
  const t0 = Math.min(...games.map((g) => g.t));
  const span = Math.max(...games.map((g) => g.t)) - t0;
  const prior = new Map(ids.map((id) => [id, span > 300 * 86400 && first.get(id)! - t0 > 150 * 86400 ? PROMOTED : 0]));

  for (let it = 0; it < 25; it++) {
    const num = new Map(ids.map((id) => [id, { gf: 0, xf: 0, ga: 0, xa: 0 }]));
    for (const g of games) {
      const H = num.get(g.h)!, A = num.get(g.a)!;
      // goles esperados con rating 0 propio, según el rival
      H.gf += g.w * g.gh;
      H.xf += g.w * base.homeGoals * Math.exp(def.get(g.a)!);
      A.gf += g.w * g.ga;
      A.xf += g.w * base.awayGoals * Math.exp(def.get(g.h)!);
      H.ga += g.w * g.ga;
      H.xa += g.w * base.awayGoals * Math.exp(atk.get(g.a)!);
      A.ga += g.w * g.gh;
      A.xa += g.w * base.homeGoals * Math.exp(atk.get(g.h)!);
    }
    for (const id of ids) {
      const n = num.get(id)!;
      const pr = prior.get(id)!;
      atk.set(id, Math.log((n.gf + PRIOR * Math.exp(-pr)) / (n.xf + PRIOR)));
      def.set(id, Math.log((n.ga + PRIOR * Math.exp(pr)) / (n.xa + PRIOR)));
    }
    // centrar: la media de la liga es 0
    const ma = ids.reduce((s, id) => s + atk.get(id)!, 0) / ids.length;
    const md = ids.reduce((s, id) => s + def.get(id)!, 0) / ids.length;
    for (const id of ids) {
      atk.set(id, atk.get(id)! - ma);
      def.set(id, def.get(id)! - md);
    }
  }

  base.rho = fitRho(games.map((g) => ({
    gh: g.gh,
    ga: g.ga,
    w: g.w,
    lh: base.homeGoals * Math.exp(atk.get(g.h)! + def.get(g.a)!),
    la: base.awayGoals * Math.exp(atk.get(g.a)! + def.get(g.h)!),
  })));

  for (const id of ids) {
    const own = games.filter((g) => g.h === id || g.a === id).sort((x, y) => x.t - y.t);
    const last = own
      .slice(-5)
      .map((g) => {
        const gf = g.h === id ? g.gh : g.ga, ga = g.h === id ? g.ga : g.gh;
        return gf > ga ? "W" : gf === ga ? "D" : "L";
      })
      .join("");
    teams.set(id, {
      attack: atk.get(id)!,
      defence: def.get(id)!,
      level,
      played: own.reduce((s, g) => s + g.w, 0),
      form: formFactor(last),
      last,
      known: true,
    });
  }
  return { base, teams };
}

function tau(i: number, j: number, lh: number, la: number, rho: number) {
  return i === 0 && j === 0 ? 1 - lh * la * rho : i === 0 && j === 1 ? 1 + lh * rho : i === 1 && j === 0 ? 1 + la * rho : i === 1 && j === 1 ? 1 - rho : 1;
}

/**
 * ρ de Dixon-Coles por máxima verosimilitud (solo cambian los marcadores 0-0, 1-0, 0-1 y 1-1, y la corrección
 * conserva la suma de probabilidades, así que basta con sumar log τ). Con prior normal alrededor de DC_RHO.
 */
export function fitRho(games: { gh: number; ga: number; w: number; lh: number; la: number }[]): number {
  const low = games.filter((g) => g.gh <= 1 && g.ga <= 1);
  if (games.length < 40) return DC_RHO;
  let best = DC_RHO, bestLL = -Infinity;
  for (let r = RHO_MIN; r <= RHO_MAX + 1e-9; r += 0.005) {
    let ll = -0.5 * ((r - DC_RHO) / RHO_PRIOR_SD) ** 2;
    let ok = true;
    for (const g of low) {
      const t = tau(g.gh, g.ga, g.lh, g.la, r);
      if (t <= 0) {
        ok = false;
        break;
      }
      ll += g.w * Math.log(t);
    }
    if (ok && ll > bestLL) {
      bestLL = ll;
      best = r;
    }
  }
  return Math.round(best * 1000) / 1000;
}

/** Sin resultados: rating aproximado desde la fila de la tabla (sin ajuste por rival). */
export function ratingFromRow(row: StandingRow | undefined, base: LeagueBaseline, level = 0): TeamRating {
  if (!row || !row.all.played) return unknownRating(level);
  const mu = (base.homeGoals + base.awayGoals) / 2;
  const n = row.all.played;
  return {
    attack: Math.log((row.all.gf + PRIOR_GOALS) / (n * mu + PRIOR_GOALS)),
    defence: Math.log((row.all.ga + PRIOR_GOALS) / (n * mu + PRIOR_GOALS)),
    level,
    played: n,
    form: formFactor(row.form),
    last: (row.form ?? "").slice(-5),
    known: true,
  };
}

/** Compatibilidad: fuerza desde la tabla. */
export const strengthFromRow = ratingFromRow;

export function expectedGoals(home: TeamRating, away: TeamRating, base: LeagueBaseline, neutral = false) {
  const mean = (base.homeGoals + base.awayGoals) / 2;
  const homeAdv = neutral ? 0 : clamp(Math.log(base.homeGoals / base.awayGoals) / 2, 0.04, 0.22);
  const lvl = home.level - away.level; // diferencia de nivel de liga, en goles (log)
  const form = home.form - away.form;
  return {
    home: clamp(mean * Math.exp(homeAdv + home.attack + away.defence + lvl + form), 0.1, 5),
    away: clamp(mean * Math.exp(-homeAdv + away.attack + home.defence - lvl - form), 0.1, 5),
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
  /** expulsados de cada lado */
  redHome?: number;
  redAway?: number;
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
  /** todos los marcadores FINALES con su probabilidad (sirve para hándicaps y totales con cualquier línea) */
  scores: { home: number; away: number; p: number }[];
  confidence: "alta" | "media" | "baja";
  confidenceScore: number;
  live: boolean;
  /** Presente si las probabilidades combinan el modelo con el mercado. */
  blend?: {
    /** peso del mercado (0..1) */
    weight: number;
    model: Outcome1x2;
    market: Outcome1x2;
    source: string;
  };
}

export interface Outcome1x2 {
  home: number;
  draw: number;
  away: number;
}

/** Probabilidades del mercado sin el margen de la casa. */
export interface MarketView extends Outcome1x2 {
  /** total de goles del mercado, con cualquier línea (2.5, 3, 4.5…); p = probabilidad del Más sin margen ni devolución */
  over?: { line: string; p: number };
  source: string;
}

export interface PredictOptions {
  live?: LiveState | null;
  /** partidos (efectivos) del equipo con menos datos */
  sample?: number;
  /** incertidumbre extra 0..1 (equipos sin datos, ligas distintas) */
  uncertainty?: number;
  /** ρ de Dixon-Coles de la liga (por defecto DC_RHO) */
  rho?: number;
}

export function predict(lambda: { home: number; away: number }, opts: PredictOptions = {}): Prediction {
  const live = opts.live ?? null;
  let lh = lambda.home;
  let la = lambda.away;
  let baseH = 0;
  let baseA = 0;

  if (live) {
    const remaining = Math.max(0.015, remainingShare(live.minute));
    const m = clamp(live.momentum ?? 0, -1, 1);
    // con uno menos: el que sufre la expulsión marca menos y el rival más (por cada jugador de diferencia)
    const reds = clamp((live.redHome ?? 0) - (live.redAway ?? 0), -3, 3);
    const redH = reds > 0 ? RED_CARD.own ** reds : RED_CARD.rival ** -reds;
    const redA = reds > 0 ? RED_CARD.rival ** reds : RED_CARD.own ** -reds;
    lh = lh * remaining * (1 + 0.25 * m) * redH;
    la = la * remaining * (1 - 0.25 * m) * redA;
    baseH = live.home;
    baseA = live.away;
  }

  // matriz de goles ADICIONALES (o totales si no es en vivo)
  const ph = Array.from({ length: MAX_GOALS + 1 }, (_, k) => poisson(k, lh));
  const pa = Array.from({ length: MAX_GOALS + 1 }, (_, k) => poisson(k, la));
  const rho = live ? 0 : (opts.rho ?? DC_RHO);

  let pHome = 0, pDraw = 0, pAway = 0, btts = 0, csH = 0, csA = 0;
  const over = { "0.5": 0, "1.5": 0, "2.5": 0, "3.5": 0, "4.5": 0 };
  const scores: { home: number; away: number; p: number }[] = [];
  let total = 0;

  for (let i = 0; i <= MAX_GOALS; i++) {
    for (let j = 0; j <= MAX_GOALS; j++) {
      const p = ph[i] * pa[j] * Math.max(0, tau(i, j, lh, la, rho));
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
  // confianza: tamaño de muestra + qué tan claro es el favorito − incertidumbre (en vivo, sube con los minutos)
  const sampleScore = Math.min(1, sample / 12);
  const clarity = clamp((top - 0.36) / 0.4, 0, 1);
  const liveBoost = live ? clamp(live.minute / 90, 0, 1) * 0.3 : 0;
  const confidenceScore = clamp(0.45 * sampleScore + 0.55 * clarity + liveBoost - 0.35 * clamp(opts.uncertainty ?? 0, 0, 1), 0, 1);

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
    topScores: [...scores]
      .sort((x, y) => y.p - x.p)
      .slice(0, 6)
      .map((s) => ({ ...s, p: n(s.p) })),
    scores: scores.filter((s) => s.p > 1e-7).map((s) => ({ ...s, p: n(s.p) })),
    confidence: confidenceScore >= 0.62 ? "alta" : confidenceScore >= 0.4 ? "media" : "baja",
    confidenceScore,
    live: !!live,
  };
}

// ---------- combinación con el mercado ----------

/** Peso del mercado: las cuotas de cierre son el mejor predictor público; el modelo aporta lo que el mercado pueda sobrerreaccionar. */
export const MARKET_WEIGHT = 0.6;
/**
 * 1X2 y probabilidad del Más de una línea de goles para unos λ (con Dixon-Coles), sin armar la predicción completa.
 * Líneas enteras y de cuarto: probabilidad "justa" sin contar la devolución (ganar / (ganar + perder)).
 */
// Vectores reutilizados: quick() se llama ~900 veces por partido al combinar con el mercado.
const PH = new Float64Array(MAX_GOALS + 1);
const PA = new Float64Array(MAX_GOALS + 1);

function poissonInto(out: Float64Array, lambda: number) {
  out[0] = Math.exp(-lambda);
  for (let k = 1; k < out.length; k++) out[k] = (out[k - 1] * lambda) / k;
}

function quick(lh: number, la: number, rho = DC_RHO, line = 2.5) {
  poissonInto(PH, lh);
  poissonInto(PA, la);
  // líneas de cuarto (2.25, 2.75) se reparten entre las dos líneas vecinas
  const quarter = Math.abs((line * 4) % 2) === 1;
  const l1 = quarter ? line - 0.25 : line, l2 = quarter ? line + 0.25 : line;
  let h = 0, d = 0, a = 0, t = 0, win = 0, lose = 0;
  for (let i = 0; i <= MAX_GOALS; i++) {
    for (let j = 0; j <= MAX_GOALS; j++) {
      const p = PH[i] * PA[j] * (i > 1 || j > 1 ? 1 : Math.max(0, tau(i, j, lh, la, rho)));
      t += p;
      if (i > j) h += p;
      else if (i === j) d += p;
      else a += p;
      const g = i + j;
      if (g > l1 + 1e-9) win += p / 2;
      else if (g < l1 - 1e-9) lose += p / 2;
      if (g > l2 + 1e-9) win += p / 2;
      else if (g < l2 - 1e-9) lose += p / 2;
    }
  }
  return { home: h / t, draw: d / t, away: a / t, over: win + lose > 0 ? win / (win + lose) : 0 };
}

/**
 * Combina el modelo con el mercado de forma coherente: busca los goles esperados (λ) cuyo 1X2
 * (y total de goles, si hay cuota) coinciden con la mezcla, y recalcula todo a partir de ellos.
 * Así goles, ambos marcan y marcadores exactos siguen siendo consistentes con el 1X2 mostrado.
 * Solo antes del partido: en vivo las cuotas pre-partido ya no sirven.
 */
export function blendWithMarket(
  lambda: { home: number; away: number },
  market: MarketView,
  opts: PredictOptions = {},
  weight = MARKET_WEIGHT,
  precomputed?: Prediction,
): Prediction {
  const model = precomputed ?? predict(lambda, opts);
  if (opts.live) return model;
  const mix = (m: number, k: number) => weight * k + (1 - weight) * m;
  const target = { home: mix(model.home, market.home), draw: mix(model.draw, market.draw), away: mix(model.away, market.away) };
  const line = market.over ? Number(market.over.line) : 2.5;
  const overTarget = market.over ? { p: mix(quick(lambda.home, lambda.away, opts.rho, line).over, market.over.p) } : null;
  const T0 = lambda.home + lambda.away;

  const loss = (T: number, s: number) => {
    const lh = T / (1 + Math.exp(-s));
    const q = quick(lh, T - lh, opts.rho, line);
    let e = (q.home - target.home) ** 2 + (q.draw - target.draw) ** 2 + (q.away - target.away) ** 2;
    e += overTarget ? (q.over - overTarget.p) ** 2 : 0.002 * Math.log(T / T0) ** 2;
    return e;
  };
  // búsqueda en rejilla gruesa y dos refinamientos (total de goles T, ventaja s = ln(λh/λa)): ~900 evaluaciones
  let best = { T: T0, s: Math.log(lambda.home / lambda.away), e: Infinity };
  const scan = (T1: number, T2: number, s1: number, s2: number, step: number) => {
    for (let T = Math.max(0.3, T1); T <= T2 + 1e-9; T += step) {
      for (let s = s1; s <= s2 + 1e-9; s += step) {
        const e = loss(T, s);
        if (e < best.e) best = { T, s, e };
      }
    }
  };
  scan(1.2, 5.0, -3.6, 3.6, 0.2);
  scan(best.T - 0.2, best.T + 0.2, best.s - 0.2, best.s + 0.2, 0.05);
  scan(best.T - 0.05, best.T + 0.05, best.s - 0.05, best.s + 0.05, 0.01);
  const lh = best.T / (1 + Math.exp(-best.s));
  // El mercado reduce la incertidumbre, salvo que contradiga fuerte a la estadística: ahí alguien sabe algo que el otro no.
  const gap = Math.max(Math.abs(model.home - market.home), Math.abs(model.draw - market.draw), Math.abs(model.away - market.away));
  const clash = clamp((gap - 0.08) * 4, 0, 0.8);
  const blended = predict({ home: lh, away: best.T - lh }, { ...opts, uncertainty: (opts.uncertainty ?? 0) * 0.5 + clash });
  return {
    ...blended,
    blend: { weight, model: { home: model.home, draw: model.draw, away: model.away }, market: { home: market.home, draw: market.draw, away: market.away }, source: market.source },
  };
}

function clamp(x: number, lo: number, hi: number) {
  return Math.min(hi, Math.max(lo, x));
}
