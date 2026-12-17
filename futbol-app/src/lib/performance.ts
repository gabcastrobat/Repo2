import { type SelectionKey, type Signal, pickProfit } from "./markets.ts";

/** Probabilidades guardadas de un pronóstico (1X2 + goles). */
export interface StoredProbs {
  home: number;
  draw: number;
  away: number;
  over25: number;
  btts: number;
  lh: number;
  la: number;
}

export interface StoredPick {
  key: SelectionKey;
  market: string;
  label: string;
  signal: Signal;
  /** cuota (la mejor) cuando se señaló por primera vez: es la que habría tomado el usuario */
  odd: number;
  bookmaker?: string;
  prob: number;
  modelProb?: number;
  edge?: number;
  priceEdge?: number;
  stake?: number;
  at: string;
}

export interface Closing {
  /** 1X2 sin margen al cierre */
  market?: { home: number; draw: number; away: number } | null;
  /** probabilidad sin margen al cierre por selección (para el CLV) */
  fair?: Partial<Record<string, number>>;
  odds?: Partial<Record<string, number>>;
}

export interface TrackedRow {
  fixtureId: number;
  leagueId: number;
  kickoff: string | Date;
  home: string;
  away: string;
  probs: { model: StoredProbs; final: StoredProbs; market?: { home: number; draw: number; away: number } | null };
  picks: StoredPick[];
  resultHome: number | null;
  resultAway: number | null;
  status: string | null;
  closing: Closing | null;
}

type P3 = { home: number; draw: number; away: number };

/** Brier del 1X2 (0 = perfecto; adivinar 1/3 a todo da ≈ 0,667). */
export function brier(p: P3, h: number, a: number) {
  const o = { home: h > a ? 1 : 0, draw: h === a ? 1 : 0, away: h < a ? 1 : 0 };
  return (p.home - o.home) ** 2 + (p.draw - o.draw) ** 2 + (p.away - o.away) ** 2;
}

/** Pérdida logarítmica del resultado ocurrido. */
export function logLoss(p: P3, h: number, a: number) {
  const q = h > a ? p.home : h === a ? p.draw : p.away;
  return -Math.log(Math.max(q, 1e-6));
}

export interface SignalStats {
  bets: number;
  won: number;
  lost: number;
  push: number;
  staked: number;
  profit: number;
  roi: number | null;
  /** CLV medio: cuota tomada × probabilidad de cierre sin margen − 1 (positivo = le ganaste al cierre) */
  clv: number | null;
  clvBeat: number | null;
  clvN: number;
  /** con stake Kelly sugerido (en % de banca) */
  kellyProfit: number;
}

export interface Report {
  settled: number;
  pending: number;
  /** comparación sobre los partidos que tienen las tres fuentes */
  compared: number;
  brier: { model: number; final: number; market: number } | null;
  logLoss: { model: number; final: number; market: number } | null;
  /** Brier usando todos los partidos cerrados (modelo y pronóstico final) */
  brierAll: { model: number; final: number } | null;
  favouriteHit: number | null;
  calibration: { bucket: string; predicted: number; observed: number; n: number }[];
  signals: Record<Signal, SignalStats>;
  byLeague: { leagueId: number; n: number; brierFinal: number; brierMarket: number | null; valueBets: number; valueRoi: number | null }[];
  recent: { fixtureId: number; home: string; away: string; kickoff: string; result: string; pick: StoredPick; profit: number; clv: number | null }[];
}

const emptySignal = (): SignalStats => ({ bets: 0, won: 0, lost: 0, push: 0, staked: 0, profit: 0, roi: null, clv: null, clvBeat: null, clvN: 0, kellyProfit: 0 });

export function buildReport(rows: TrackedRow[]): Report {
  const done = rows.filter((r) => r.status === "ok" && r.resultHome !== null && r.resultAway !== null);
  const pending = rows.filter((r) => !r.status).length;

  let cN = 0, bM = 0, bF = 0, bK = 0, lM = 0, lF = 0, lK = 0, aM = 0, aF = 0, fav = 0;
  const buckets = Array.from({ length: 10 }, () => ({ p: 0, o: 0, n: 0 }));
  const leagues = new Map<number, { n: number; bF: number; bK: number; kN: number; vb: number; vp: number }>();
  const signals: Record<Signal, SignalStats> = { valor: emptySignal(), precio: emptySignal() };
  const clvSum: Record<Signal, { s: number; beat: number; n: number }> = { valor: { s: 0, beat: 0, n: 0 }, precio: { s: 0, beat: 0, n: 0 } };
  const recent: Report["recent"] = [];

  for (const r of done) {
    const h = r.resultHome!, a = r.resultAway!;
    const fin = r.probs.final, mod = r.probs.model;
    const mkt = r.closing?.market ?? r.probs.market ?? null;
    aM += brier(mod, h, a);
    aF += brier(fin, h, a);
    const top = Math.max(fin.home, fin.draw, fin.away);
    const hit = (top === fin.home && h > a) || (top === fin.away && h < a) || (top === fin.draw && h === a);
    if (hit) fav++;
    if (mkt) {
      cN++;
      bM += brier(mod, h, a);
      bF += brier(fin, h, a);
      bK += brier(mkt, h, a);
      lM += logLoss(mod, h, a);
      lF += logLoss(fin, h, a);
      lK += logLoss(mkt, h, a);
    }
    for (const [p, occurred] of [[fin.home, h > a], [fin.draw, h === a], [fin.away, h < a]] as const) {
      const b = buckets[Math.min(9, Math.floor(p * 10))];
      b.p += p;
      b.o += occurred ? 1 : 0;
      b.n++;
    }
    const lg = leagues.get(r.leagueId) ?? { n: 0, bF: 0, bK: 0, kN: 0, vb: 0, vp: 0 };
    lg.n++;
    lg.bF += brier(fin, h, a);
    if (mkt) {
      lg.bK += brier(mkt, h, a);
      lg.kN++;
    }
    for (const pk of r.picks ?? []) {
      const s = signals[pk.signal];
      if (!s) continue;
      const profit = pickProfit(pk.key, pk.odd, h, a);
      s.bets++;
      s.staked++;
      s.profit += profit;
      s.kellyProfit += (pk.stake ?? 0) * profit;
      if (profit > 1e-9) s.won++;
      else if (profit < -1e-9) s.lost++;
      else s.push++;
      const fair = r.closing?.fair?.[pk.key];
      const clv = fair ? pk.odd * fair - 1 : null;
      if (clv !== null) {
        clvSum[pk.signal].s += clv;
        clvSum[pk.signal].n++;
        if (clv > 0) clvSum[pk.signal].beat++;
      }
      if (pk.signal === "valor") {
        lg.vb++;
        lg.vp += profit;
      }
      recent.push({ fixtureId: r.fixtureId, home: r.home, away: r.away, kickoff: new Date(r.kickoff).toISOString(), result: `${h}-${a}`, pick: pk, profit, clv });
    }
    leagues.set(r.leagueId, lg);
  }

  for (const k of Object.keys(signals) as Signal[]) {
    const s = signals[k];
    s.roi = s.staked ? s.profit / s.staked : null;
    s.clvN = clvSum[k].n;
    s.clv = clvSum[k].n ? clvSum[k].s / clvSum[k].n : null;
    s.clvBeat = clvSum[k].n ? clvSum[k].beat / clvSum[k].n : null;
  }

  return {
    settled: done.length,
    pending,
    compared: cN,
    brier: cN ? { model: bM / cN, final: bF / cN, market: bK / cN } : null,
    logLoss: cN ? { model: lM / cN, final: lF / cN, market: lK / cN } : null,
    brierAll: done.length ? { model: aM / done.length, final: aF / done.length } : null,
    favouriteHit: done.length ? fav / done.length : null,
    calibration: buckets
      .map((b, i) => ({ bucket: `${i * 10}–${i * 10 + 10}%`, predicted: b.n ? b.p / b.n : 0, observed: b.n ? b.o / b.n : 0, n: b.n }))
      .filter((b) => b.n > 0),
    signals,
    byLeague: [...leagues.entries()]
      .map(([leagueId, l]) => ({ leagueId, n: l.n, brierFinal: l.bF / l.n, brierMarket: l.kN ? l.bK / l.kN : null, valueBets: l.vb, valueRoi: l.vb ? l.vp / l.vb : null }))
      .sort((a, b) => b.n - a.n),
    recent: recent.sort((a, b) => b.kickoff.localeCompare(a.kickoff)).slice(0, 30),
  };
}
