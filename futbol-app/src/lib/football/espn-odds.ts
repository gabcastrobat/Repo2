/* eslint-disable @typescript-eslint/no-explicit-any */
import type { BookmakerOdds, MatchOdds, OddsMarket } from "./types";

/** Cuotas de ESPN (DraftKings y Bet365) → formato de la app. Sin dependencias: se prueba en tests/. */

const num = (v: any): number | null => {
  const n = typeof v === "number" ? v : Number.parseFloat(v?.value ?? v?.displayValue ?? v);
  return Number.isFinite(n) ? n : null;
};

/** Cuota americana (+295 / -105) → decimal. "OFF" (mercado cerrado) → null. */
export function decimal(american: any): number | null {
  const n = Number.parseFloat(String(american ?? "").replace(/[^\d.+-]/g, ""));
  if (!Number.isFinite(n) || n === 0) return null;
  const d = n > 0 ? 1 + n / 100 : 1 + 100 / Math.abs(n);
  return Math.round(d * 100) / 100;
}

/** Cuota fraccionaria británica ("10/11", "EVS") → decimal. */
export function fractional(v: any): number | null {
  const s = String(v ?? "").trim().toUpperCase();
  if (s === "EVS" || s === "EVENS") return 2;
  const m = s.match(/^(\d+)\/(\d+)$/);
  if (!m || !Number(m[2])) return null;
  return Math.round((1 + Number(m[1]) / Number(m[2])) * 1000) / 1000;
}

const lineOf = (raw: any): number | null => {
  const n = Number.parseFloat(String(raw ?? "").replace(/^[ou]/i, ""));
  return Number.isFinite(n) ? n : null;
};
const signed = (x: number) => (x > 0 ? `+${x}` : String(x));

/**
 * Qué precio tomar según el momento:
 *  - "pre": antes del partido → precio actual (ESPN lo llama `current` o, si no está, `close`) y apertura.
 *  - "live": en juego → solo `current` si el mercado sigue abierto. ESPN deja `close` con la cuota
 *    PRE-PARTIDO y `current: "OFF"`: usar `close` aquí mostraba cuotas viejas como si fueran en vivo.
 *  - "closing": cuota de cierre (la última antes del inicio), para medir el CLV.
 */
export type OddsMode = "pre" | "live" | "closing";

function priceOf(side: any, mode: OddsMode): { odd: number | null; open: number | null } {
  const cur = decimal(side?.current?.odds);
  const close = decimal(side?.close?.odds);
  const open = decimal(side?.open?.odds);
  if (mode === "live") return { odd: cur, open: null };
  if (mode === "closing") return { odd: close ?? cur, open };
  return { odd: cur ?? close ?? open, open };
}

/** Bloque de DraftKings (formato americano, con apertura/cierre). */
function draftKings(o: any, mode: OddsMode): BookmakerOdds | null {
  const markets: OddsMarket[] = [];
  const ml = o.moneyline;
  const legacy = mode === "pre"; // campos sueltos (homeTeamOdds.moneyLine…) solo son fiables antes del partido
  const h = ml ? priceOf(ml.home, mode) : { odd: legacy ? decimal(o.homeTeamOdds?.moneyLine) : null, open: null };
  const d = ml ? priceOf(ml.draw, mode) : { odd: legacy ? decimal(o.drawOdds?.moneyLine) : null, open: null };
  const a = ml ? priceOf(ml.away, mode) : { odd: legacy ? decimal(o.awayTeamOdds?.moneyLine) : null, open: null };
  if (h.odd && d.odd && a.odd) {
    markets.push({
      id: 1,
      name: "Match Winner",
      values: [
        { label: "Home", odd: h.odd, open: h.open },
        { label: "Draw", odd: d.odd, open: d.open },
        { label: "Away", odd: a.odd, open: a.open },
      ],
    });
  }

  // Total de goles: la línea puede cambiar entre apertura y cierre (o3.5 → o2.5); la apertura solo cuenta si es la misma línea.
  const tot = o.total;
  const pickLine = (side: any) => (mode === "live" ? side?.current : mode === "closing" ? (side?.close ?? side?.current) : (side?.current ?? side?.close ?? side?.open));
  const ovSide = pickLine(tot?.over), unSide = pickLine(tot?.under);
  let line = lineOf(ovSide?.line);
  let ov = decimal(ovSide?.odds), un = decimal(unSide?.odds);
  if (!tot && legacy) {
    line = typeof o.overUnder === "number" ? o.overUnder : null;
    ov = decimal(o.overOdds);
    un = decimal(o.underOdds);
  }
  if (line !== null && ov && un) {
    const sameOpen = lineOf(tot?.over?.open?.line) === line;
    markets.push({
      id: 5,
      name: "Goals Over/Under",
      values: [
        { label: `Over ${line}`, odd: ov, open: sameOpen ? decimal(tot?.over?.open?.odds) : null },
        { label: `Under ${line}`, odd: un, open: sameOpen ? decimal(tot?.under?.open?.odds) : null },
      ],
    });
  }

  // Hándicap (spread): en fútbol suele ser ±0.5 o ±1.5, equivale al hándicap asiático.
  const ps = o.pointSpread;
  const hs = pickLine(ps?.home), as = pickLine(ps?.away);
  const hl = lineOf(hs?.line), al = lineOf(as?.line);
  const ho = decimal(hs?.odds), ao = decimal(as?.odds);
  if (hl !== null && al !== null && ho && ao) {
    const sameOpen = lineOf(ps?.home?.open?.line) === hl;
    markets.push({
      id: 4,
      name: "Asian Handicap",
      values: [
        { label: `Home ${signed(hl)}`, odd: ho, open: sameOpen ? decimal(ps?.home?.open?.odds) : null },
        { label: `Away ${signed(al)}`, odd: ao, open: sameOpen ? decimal(ps?.away?.open?.odds) : null },
      ],
    });
  }
  if (!markets.length) return null;
  return { id: Number(o.provider?.id ?? 100), name: o.provider?.displayName ?? o.provider?.name ?? "DraftKings", markets };
}

/** Bloque de Bet365 (decimal y fraccionario, sin apertura): 1X2, doble oportunidad y línea de goles asiática. */
function bet365(o: any): BookmakerOdds | null {
  const markets: OddsMarket[] = [];
  const h = num(o.homeTeamOdds?.odds?.value), d = num(o.drawOdds?.value), a = num(o.awayTeamOdds?.odds?.value);
  if (h && d && a && h > 1 && d > 1 && a > 1) {
    markets.push({ id: 1, name: "Match Winner", values: [{ label: "Home", odd: h }, { label: "Draw", odd: d }, { label: "Away", odd: a }] });
  }
  const t = o.bettingOdds?.teamOdds ?? {};
  const f = (k: string) => fractional(t[k]?.value);
  const dc = [
    { label: "Home/Draw", odd: f("preMatchDoubleChanceHomeOrDraw") },
    { label: "Home/Away", odd: f("preMatchDoubleChanceHomeOrAway") },
    { label: "Draw/Away", odd: f("preMatchDoubleChanceDrawOrAway") },
  ].filter((v): v is { label: string; odd: number } => !!v.odd);
  if (dc.length) markets.push({ id: 12, name: "Double Chance", values: dc });
  const gl = lineOf(t.preMatchOverUnderHandicap?.value);
  const go = f("preMatchGoalLineOver"), gu = f("preMatchGoalLineUnder");
  if (gl !== null && go && gu) {
    markets.push({ id: 5, name: "Goals Over/Under", values: [{ label: `Over ${gl}`, odd: go }, { label: `Under ${gl}`, odd: gu }] });
  }
  if (!markets.length) return null;
  return { id: Number(o.provider?.id ?? 2000), name: o.provider?.name ?? "Bet 365", markets };
}

/** Todas las casas que trae ESPN para un partido (scoreboard: DraftKings; summary: DraftKings + Bet365). */
export function mapOdds(fixtureId: number, raw: any[] | undefined, mode: OddsMode): MatchOdds | null {
  const books: BookmakerOdds[] = [];
  const seen = new Set<string>();
  for (const o of raw ?? []) {
    if (!o) continue;
    const isB365 = /365/.test(String(o.provider?.name ?? "")) || (o.homeTeamOdds?.odds?.value !== undefined && !o.moneyline);
    // Bet365 no indica si el precio sigue vigente: en vivo no se usa (sería la cuota pre-partido).
    const b = isB365 ? (mode === "live" ? null : bet365(o)) : o.moneyline || o.homeTeamOdds || o.total ? draftKings(o, mode) : null;
    if (b && !seen.has(b.name)) {
      seen.add(b.name);
      books.push(b);
    }
  }
  if (!books.length) return null;
  return { fixtureId, live: mode === "live", updatedAt: null, bookmakers: books };
}

