import type { MatchOdds } from "./football/types";
import type { MarketView, Prediction } from "./predict";

/** Selecciones canónicas: las más usadas en casas como Betplay. */
export const SELECTIONS = {
  home: { market: "1X2", label: "1 · Local" },
  draw: { market: "1X2", label: "X · Empate" },
  away: { market: "1X2", label: "2 · Visitante" },
  "1X": { market: "Doble oportunidad", label: "1X" },
  "12": { market: "Doble oportunidad", label: "12" },
  X2: { market: "Doble oportunidad", label: "X2" },
  over15: { market: "Goles", label: "Más de 1.5" },
  under15: { market: "Goles", label: "Menos de 1.5" },
  over25: { market: "Goles", label: "Más de 2.5" },
  under25: { market: "Goles", label: "Menos de 2.5" },
  over35: { market: "Goles", label: "Más de 3.5" },
  under35: { market: "Goles", label: "Menos de 3.5" },
  bttsYes: { market: "Ambos marcan", label: "Sí" },
  bttsNo: { market: "Ambos marcan", label: "No" },
} as const;

export type StaticKey = keyof typeof SELECTIONS;
/**
 * Selección: una fija (1X2, doble oportunidad, goles 1.5/2.5/3.5, ambos marcan) o una con línea variable:
 *  - `ou:<línea>:over|under`   total de goles con cualquier línea (2, 2.25, 2.75, 3…)
 *  - `ah:<línea>:home|away`    hándicap asiático; la línea es la del lado elegido (home -0.5 / away +0.5)
 */
export type SelectionKey = StaticKey | `ou:${string}` | `ah:${string}`;
export const SELECTION_KEYS = Object.keys(SELECTIONS) as StaticKey[];

const STATIC_OU: Record<string, [StaticKey, StaticKey]> = { "1.5": ["over15", "under15"], "2.5": ["over25", "under25"], "3.5": ["over35", "under35"] };

const fmtLine = (x: number) => String(Math.round(x * 100) / 100);

export function describe(key: SelectionKey, home = "Local", away = "Visitante"): { market: string; label: string } {
  if (key in SELECTIONS) return SELECTIONS[key as StaticKey];
  const [kind, line, side] = key.split(":");
  const l = Number(line);
  if (kind === "ou") return { market: "Goles", label: `${side === "over" ? "Más" : "Menos"} de ${fmtLine(l)}` };
  return { market: "Hándicap asiático", label: `${side === "home" ? home : away} ${l > 0 ? "+" : ""}${fmtLine(l)}` };
}

const MARKET_PATTERNS: { re: RegExp; map: Record<string, StaticKey> }[] = [
  { re: /^(match winner|fulltime result|1x2)$/i, map: { home: "home", draw: "draw", away: "away", "1": "home", x: "draw", "2": "away" } },
  { re: /^double chance$/i, map: { "home/draw": "1X", "home/away": "12", "draw/away": "X2" } },
  { re: /^both teams (to )?score$/i, map: { yes: "bttsYes", no: "bttsNo" } },
];
const TOTALS = /^(goals over\/under|over\/under line|over\/under)$/i;
const HANDICAP = /^asian handicap$/i;

export function selectionOf(marketName: string, label: string): SelectionKey | null {
  const name = marketName.trim();
  const v = label.trim().toLowerCase();
  if (TOTALS.test(name)) {
    const m = v.match(/^(over|under)\s*([\d.]+)$/);
    if (!m) return null;
    const line = Number(m[2]);
    if (!Number.isFinite(line) || (line * 4) % 1 !== 0) return null;
    const fixed = STATIC_OU[fmtLine(line)];
    if (fixed) return m[1] === "over" ? fixed[0] : fixed[1];
    return `ou:${fmtLine(line)}:${m[1]}`;
  }
  if (HANDICAP.test(name)) {
    const m = v.match(/^(home|away)\s*([+-]?[\d.]+)$/);
    if (!m) return null;
    const line = Number(m[2]);
    if (!Number.isFinite(line) || (line * 4) % 1 !== 0) return null;
    return `ah:${fmtLine(line)}:${m[1]}`;
  }
  const p = MARKET_PATTERNS.find((x) => x.re.test(name));
  return p ? (p.map[v] ?? null) : null;
}

// ---------- liquidación: probabilidad, valor esperado y resultado de una apuesta ----------

/**
 * Para líneas con "push" (devolución) y líneas de cuarto (2.25 = mitad a 2 y mitad a 2.5) se usan dos pesos:
 *   A = probabilidad (ponderada) de GANAR, B = de PERDER. El push no cuenta.
 *   valor esperado por unidad = A·(cuota − 1) − B · probabilidad "justa" = A / (A + B) · cuota justa = (A + B) / A.
 * En mercados sin push (1X2, 2.5…) A = p y B = 1 − p, y todo queda como siempre.
 */
export interface Settle {
  A: number;
  B: number;
}

/** Margen de goles: ganancia (+1), push (0) o pérdida (−1) de una línea entera o de media. */
function lineOutcome(diff: number): 1 | 0 | -1 {
  return diff > 1e-9 ? 1 : diff < -1e-9 ? -1 : 0;
}

/** Divide una línea de cuarto en sus dos mitades. */
function halves(line: number): number[] {
  return Math.abs((line * 4) % 2) === 1 ? [line - 0.25, line + 0.25] : [line];
}

/** Resultado por unidad de una selección de línea, dado el marcador final (positivo = ganancia neta). */
function lineProfit(kind: string, line: number, side: string, h: number, a: number, odd: number): number {
  const parts = halves(line);
  let r = 0;
  for (const l of parts) {
    const diff = kind === "ou" ? (side === "over" ? h + a - l : l - (h + a)) : side === "home" ? h - a + l : a - h + l;
    const o = lineOutcome(diff);
    r += (o === 1 ? odd - 1 : o === -1 ? -1 : 0) / parts.length;
  }
  return r;
}

export function settleOf(p: Prediction, key: SelectionKey): Settle {
  const fixed = (x: number): Settle => ({ A: x, B: 1 - x });
  switch (key) {
    case "home": return fixed(p.home);
    case "draw": return fixed(p.draw);
    case "away": return fixed(p.away);
    case "1X": return fixed(p.home + p.draw);
    case "12": return fixed(p.home + p.away);
    case "X2": return fixed(p.draw + p.away);
    case "over15": return fixed(p.over["1.5"]);
    case "under15": return fixed(1 - p.over["1.5"]);
    case "over25": return fixed(p.over["2.5"]);
    case "under25": return fixed(1 - p.over["2.5"]);
    case "over35": return fixed(p.over["3.5"]);
    case "under35": return fixed(1 - p.over["3.5"]);
    case "bttsYes": return fixed(p.btts);
    case "bttsNo": return fixed(1 - p.btts);
  }
  const [kind, line, side] = key.split(":");
  const parts = halves(Number(line));
  let A = 0, B = 0;
  for (const s of p.scores) {
    for (const l of parts) {
      const diff = kind === "ou" ? (side === "over" ? s.home + s.away - l : l - (s.home + s.away)) : side === "home" ? s.home - s.away + l : s.away - s.home + l;
      const o = lineOutcome(diff);
      if (o === 1) A += s.p / parts.length;
      else if (o === -1) B += s.p / parts.length;
    }
  }
  return { A, B };
}

/** Probabilidad "justa" de la selección (sin contar el push). */
export function modelProbability(p: Prediction, key: SelectionKey): number {
  const { A, B } = settleOf(p, key);
  return A + B > 0 ? A / (A + B) : 0;
}

/** Valor esperado por unidad apostada a esa cuota. */
export function expectedValue(p: Prediction, key: SelectionKey, odd: number): number {
  const { A, B } = settleOf(p, key);
  return A * (odd - 1) - B;
}

/** Ganancia neta por unidad de una apuesta ya jugada (marcador a los 90'). */
export function pickProfit(key: SelectionKey, odd: number, h: number, a: number): number {
  const win = (ok: boolean) => (ok ? odd - 1 : -1);
  switch (key) {
    case "home": return win(h > a);
    case "draw": return win(h === a);
    case "away": return win(h < a);
    case "1X": return win(h >= a);
    case "12": return win(h !== a);
    case "X2": return win(h <= a);
    case "over15": return win(h + a > 1.5);
    case "under15": return win(h + a < 1.5);
    case "over25": return win(h + a > 2.5);
    case "under25": return win(h + a < 2.5);
    case "over35": return win(h + a > 3.5);
    case "under35": return win(h + a < 3.5);
    case "bttsYes": return win(h > 0 && a > 0);
    case "bttsNo": return win(!(h > 0 && a > 0));
  }
  const [kind, line, side] = key.split(":");
  return lineProfit(kind, Number(line), side, h, a, odd);
}

// ---------- cuotas del mercado ----------

export interface BestOdd {
  odd: number;
  bookmaker: string;
  /** cuota promedio entre casas */
  avg: number;
  count: number;
  /** apertura promedio (si la fuente la da) */
  open?: number;
}

/** Mejor cuota (y promedio) por selección entre todas las casas. */
export function bestOdds(odds: MatchOdds | null | undefined): Partial<Record<SelectionKey, BestOdd>> {
  const out: Partial<Record<SelectionKey, BestOdd & { sum: number; openSum: number; openN: number }>> = {};
  for (const b of odds?.bookmakers ?? []) {
    for (const mk of b.markets) {
      for (const v of mk.values) {
        const key = selectionOf(mk.name, v.label);
        if (!key || !(v.odd > 1)) continue;
        const cur = out[key] ?? (out[key] = { odd: 0, bookmaker: "", avg: 0, count: 0, sum: 0, openSum: 0, openN: 0 });
        cur.sum += v.odd;
        cur.count += 1;
        cur.avg = cur.sum / cur.count;
        if (v.open && v.open > 1) {
          cur.openSum += v.open;
          cur.openN += 1;
          cur.open = cur.openSum / cur.openN;
        }
        if (v.odd > cur.odd) {
          cur.odd = v.odd;
          cur.bookmaker = b.name;
        }
      }
    }
  }
  return out;
}

/** Selecciones que se reparten el 100% entre sí (para quitar el margen). La doble oportunidad no tiene grupo. */
export function groupOf(key: SelectionKey): SelectionKey[] | null {
  if (key === "home" || key === "draw" || key === "away") return ["home", "draw", "away"];
  if (key === "bttsYes" || key === "bttsNo") return ["bttsYes", "bttsNo"];
  for (const [over, under] of Object.values(STATIC_OU)) if (key === over || key === under) return [over, under];
  const [kind, line, side] = key.split(":");
  if (kind === "ou") return [`ou:${line}:over`, `ou:${line}:under`];
  if (kind === "ah") {
    const l = Number(line);
    const other = fmtLine(-l);
    return side === "home" ? [key, `ah:${other}:away`] : [`ah:${other}:home`, key];
  }
  return null;
}

/** Probabilidad del consenso de las casas, sin margen (cuotas promedio normalizadas). */
export function consensusProbability(best: Partial<Record<SelectionKey, BestOdd>>, key: SelectionKey, field: "avg" | "open" = "avg"): number | null {
  const g = groupOf(key);
  if (!g) return null;
  const inv = g.map((k) => {
    const o = best[k]?.[field];
    return o && o > 1 ? 1 / o : null;
  });
  if (inv.some((x) => x === null)) return null;
  const sum = (inv as number[]).reduce((s, x) => s + x, 0);
  const own = best[key]?.[field];
  return own ? 1 / own / sum : null;
}

/** Margen de la casa en 1X2 (overround). */
export function margin1x2(best: Partial<Record<SelectionKey, BestOdd>>) {
  const h = best.home?.avg, d = best.draw?.avg, a = best.away?.avg;
  if (!h || !d || !a) return null;
  return 1 / h + 1 / d + 1 / a - 1;
}

export interface Pick {
  key: SelectionKey;
  market: string;
  label: string;
  /** probabilidad del pronóstico final (modelo + mercado, si hay cuotas) */
  prob: number;
  fairOdd: number;
  odd?: number;
  bookmaker?: string;
  /** cuántas casas ofrecen la selección */
  books?: number;
  /** valor esperado por unidad con el pronóstico final: p·cuota − 1 (con push en líneas asiáticas) */
  edge?: number;
  /** probabilidad y ventaja del modelo estadístico SOLO (sin mezclar con el mercado) */
  modelProb?: number;
  modelEdge?: number;
  /** la mejor cuota frente al consenso sin margen de las casas (≥ 2 casas): una casa paga de más */
  priceEdge?: number;
  /** fracción de la banca sugerida (¼ de Kelly, tope 5%) */
  stake?: number;
  /**
   * El modelo estadístico contradice fuerte al mercado en este partido (≥ 15 pts en 1X2): su "ventaja" no es
   * fiable (suele faltarle información: plantilla, lesiones, rotaciones), así que no cuenta como valor ni lleva stake.
   */
  distrust?: boolean;
}

/** Diferencia de 1X2 entre modelo y mercado a partir de la cual no se confía en la ventaja del modelo. */
export const DISTRUST_GAP = 0.15;

/** Mayor diferencia (1, X o 2) entre el modelo estadístico y el mercado sin margen; null si no se combinaron. */
export function modelMarketGap(p: Prediction): number | null {
  const b = p.blend;
  if (!b) return null;
  return Math.max(Math.abs(b.model.home - b.market.home), Math.abs(b.model.draw - b.market.draw), Math.abs(b.model.away - b.market.away));
}

/** ¼ de Kelly con push: f = (A·(c−1) − B) / ((c−1)·(A+B)). */
function kelly(s: Settle, odd: number) {
  const b = odd - 1;
  if (b <= 0 || s.A + s.B <= 0) return 0;
  const f = (s.A * b - s.B) / (b * (s.A + s.B));
  return Math.max(0, Math.min(0.05, f / 4));
}

/**
 * Selecciones ordenadas: primero las de valor, luego las más probables.
 * `model` = predicción del modelo estadístico solo, para mostrar su ventaja por separado.
 */
export function rankPicks(p: Prediction, odds?: MatchOdds | null, model?: Prediction | null, names: { home?: string; away?: string } = {}): Pick[] {
  const best = bestOdds(odds);
  const gap = modelMarketGap(p);
  const distrust = gap !== null && gap >= DISTRUST_GAP;
  const keys = new Set<SelectionKey>([...SELECTION_KEYS, ...(Object.keys(best) as SelectionKey[])]);
  return [...keys]
    .map((key): Pick => {
      const s = settleOf(p, key);
      const prob = s.A + s.B > 0 ? s.A / (s.A + s.B) : 0;
      const b = best[key];
      const d = describe(key, names.home, names.away);
      const pick: Pick = { key, market: d.market, label: d.label, prob, fairOdd: 1 / Math.max(prob, 0.001) };
      if (model) pick.modelProb = modelProbability(model, key);
      if (b) {
        pick.odd = b.odd;
        pick.bookmaker = b.bookmaker;
        pick.books = b.count;
        pick.edge = s.A * (b.odd - 1) - s.B;
        pick.stake = distrust ? 0 : kelly(s, b.odd);
        if (distrust) pick.distrust = true;
        if (model) pick.modelEdge = expectedValue(model, key, b.odd);
        const cons = b.count >= 2 ? consensusProbability(best, key) : null;
        if (cons) pick.priceEdge = cons * b.odd - 1;
      }
      return pick;
    })
    .filter((pk) => pk.odd !== undefined || pk.key in SELECTIONS)
    .sort((a, b) => (b.edge ?? -1) - (a.edge ?? -1) || b.prob - a.prob);
}

export const VALUE_EDGE = 0.05;
export const PRICE_EDGE = 0.02;

/** Selección con valor según el pronóstico: ventaja ≥ 5% y probabilidad mínima razonable. */
export function isValue(pick: Pick) {
  return !pick.distrust && pick.edge !== undefined && pick.edge >= VALUE_EDGE && pick.prob >= 0.3;
}

/** Mejor precio: con varias casas, una paga ≥ 2% por encima del consenso sin margen. No depende del modelo. */
export function isPriceValue(pick: Pick) {
  return pick.priceEdge !== undefined && pick.priceEdge >= PRICE_EDGE && pick.prob >= 0.2;
}

export type Signal = "valor" | "precio";
export function signalOf(pick: Pick): Signal | null {
  return isValue(pick) ? "valor" : isPriceValue(pick) ? "precio" : null;
}

/**
 * Probabilidades implícitas del mercado SIN margen (normalizando 1/cuota), con la cuota promedio entre casas.
 * null si no hay 1X2 completo, si son cuotas en vivo o si el margen es raro (datos dudosos).
 */
export function marketView(odds: MatchOdds | null | undefined, field: "avg" | "open" = "avg"): MarketView | null {
  if (!odds || odds.live) return null;
  const best = bestOdds(odds);
  const h = best.home?.[field], d = best.draw?.[field], a = best.away?.[field];
  if (!h || !d || !a) return null;
  const sum = 1 / h + 1 / d + 1 / a;
  if (sum < 1 || sum > 1.25) return null;
  const view: MarketView = {
    home: 1 / h / sum,
    draw: 1 / d / sum,
    away: 1 / a / sum,
    source: odds.bookmakers.length === 1 ? odds.bookmakers[0].name : `${odds.bookmakers.length} casas`,
  };
  // total de goles: la línea más cercana a 2.5 que tenga Más y Menos (las casas publican la principal: 2.5, 3, 4.5…)
  const lines = new Map<number, [SelectionKey, SelectionKey]>();
  for (const [l, pair] of Object.entries(STATIC_OU)) lines.set(Number(l), pair);
  for (const k of Object.keys(best)) {
    const m = k.match(/^ou:([\d.]+):over$/);
    if (m) lines.set(Number(m[1]), [k as SelectionKey, `ou:${m[1]}:under`]);
  }
  const ordered = [...lines.entries()].sort((x, y) => Math.abs(x[0] - 2.5) - Math.abs(y[0] - 2.5));
  for (const [line, [ok, uk]] of ordered) {
    const o = best[ok]?.[field], u = best[uk]?.[field];
    if (o && u) {
      view.over = { line: fmtLine(line), p: 1 / o / (1 / o + 1 / u) };
      break;
    }
  }
  return view;
}

export interface Movement {
  /** cambio de probabilidad sin margen desde la apertura (positivo = el mercado le da más) */
  home: number;
  draw: number;
  away: number;
  open: { home: number; draw: number; away: number };
  now: { home: number; draw: number; away: number };
}

/** Cómo se movió el 1X2 desde la apertura (solo si la fuente da apertura). */
export function movement(odds: MatchOdds | null | undefined): Movement | null {
  const now = marketView(odds, "avg"), open = marketView(odds, "open");
  if (!now || !open) return null;
  return {
    home: now.home - open.home,
    draw: now.draw - open.draw,
    away: now.away - open.away,
    open: { home: open.home, draw: open.draw, away: open.away },
    now: { home: now.home, draw: now.draw, away: now.away },
  };
}
