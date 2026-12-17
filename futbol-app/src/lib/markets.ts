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

export type SelectionKey = keyof typeof SELECTIONS;
export const SELECTION_KEYS = Object.keys(SELECTIONS) as SelectionKey[];

const MARKET_PATTERNS: { re: RegExp; map: Record<string, SelectionKey> }[] = [
  { re: /^(match winner|fulltime result|1x2)$/i, map: { home: "home", draw: "draw", away: "away", "1": "home", x: "draw", "2": "away" } },
  { re: /^double chance$/i, map: { "home/draw": "1X", "home/away": "12", "draw/away": "X2" } },
  {
    re: /^(goals over\/under|over\/under line|over\/under)$/i,
    map: { "over 1.5": "over15", "under 1.5": "under15", "over 2.5": "over25", "under 2.5": "under25", "over 3.5": "over35", "under 3.5": "under35" },
  },
  { re: /^both teams (to )?score$/i, map: { yes: "bttsYes", no: "bttsNo" } },
];

export function selectionOf(marketName: string, label: string): SelectionKey | null {
  const m = MARKET_PATTERNS.find((p) => p.re.test(marketName.trim()));
  if (!m) return null;
  return m.map[label.trim().toLowerCase()] ?? null;
}

export interface BestOdd {
  odd: number;
  bookmaker: string;
  /** cuota promedio entre casas */
  avg: number;
  count: number;
}

/** Mejor cuota (y promedio) por selección entre todas las casas. */
export function bestOdds(odds: MatchOdds | null | undefined): Partial<Record<SelectionKey, BestOdd>> {
  const out: Partial<Record<SelectionKey, BestOdd & { sum: number }>> = {};
  for (const b of odds?.bookmakers ?? []) {
    for (const mk of b.markets) {
      for (const v of mk.values) {
        const key = selectionOf(mk.name, v.label);
        if (!key) continue;
        const cur = out[key];
        if (!cur) out[key] = { odd: v.odd, bookmaker: b.name, avg: v.odd, count: 1, sum: v.odd };
        else {
          cur.sum += v.odd;
          cur.count += 1;
          cur.avg = cur.sum / cur.count;
          if (v.odd > cur.odd) {
            cur.odd = v.odd;
            cur.bookmaker = b.name;
          }
        }
      }
    }
  }
  return out;
}

export function modelProbability(p: Prediction, key: SelectionKey): number {
  switch (key) {
    case "home": return p.home;
    case "draw": return p.draw;
    case "away": return p.away;
    case "1X": return p.home + p.draw;
    case "12": return p.home + p.away;
    case "X2": return p.draw + p.away;
    case "over15": return p.over["1.5"];
    case "under15": return 1 - p.over["1.5"];
    case "over25": return p.over["2.5"];
    case "under25": return 1 - p.over["2.5"];
    case "over35": return p.over["3.5"];
    case "under35": return 1 - p.over["3.5"];
    case "bttsYes": return p.btts;
    case "bttsNo": return 1 - p.btts;
  }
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
  prob: number;
  fairOdd: number;
  odd?: number;
  bookmaker?: string;
  /** valor esperado por unidad apostada: p*cuota - 1 */
  edge?: number;
}

/**
 * Selecciones ordenadas: primero las de valor (el modelo ve más probabilidad que la casa),
 * luego las más probables.
 */
export function rankPicks(p: Prediction, odds?: MatchOdds | null): Pick[] {
  const best = bestOdds(odds);
  return SELECTION_KEYS.map((key) => {
    const prob = modelProbability(p, key);
    const b = best[key];
    return {
      key,
      market: SELECTIONS[key].market,
      label: SELECTIONS[key].label,
      prob,
      fairOdd: 1 / Math.max(prob, 0.001),
      odd: b?.odd,
      bookmaker: b?.bookmaker,
      edge: b ? prob * b.odd - 1 : undefined,
    };
  }).sort((a, b) => (b.edge ?? -1) - (a.edge ?? -1) || b.prob - a.prob);
}

/** Selección con valor: ventaja ≥ 5% y probabilidad mínima razonable. */
export function isValue(pick: Pick) {
  return pick.edge !== undefined && pick.edge >= 0.05 && pick.prob >= 0.3;
}

/**
 * Probabilidades implícitas del mercado SIN margen (normalizando 1/cuota), con la cuota promedio entre casas.
 * null si no hay 1X2 completo, si son cuotas en vivo o si el margen es raro (datos dudosos).
 */
export function marketView(odds: MatchOdds | null | undefined): MarketView | null {
  if (!odds || odds.live) return null;
  const best = bestOdds(odds);
  const h = best.home?.avg, d = best.draw?.avg, a = best.away?.avg;
  if (!h || !d || !a) return null;
  const sum = 1 / h + 1 / d + 1 / a;
  if (sum < 1 || sum > 1.25) return null;
  const view: MarketView = {
    home: 1 / h / sum,
    draw: 1 / d / sum,
    away: 1 / a / sum,
    source: odds.bookmakers.length === 1 ? odds.bookmakers[0].name : `${odds.bookmakers.length} casas`,
  };
  for (const line of ["2.5", "1.5", "3.5"] as const) {
    const k = line.replace(".", "");
    const o = best[`over${k}` as SelectionKey]?.avg, u = best[`under${k}` as SelectionKey]?.avg;
    if (o && u) {
      view.over = { line, p: 1 / o / (1 / o + 1 / u) };
      break;
    }
  }
  return view;
}
