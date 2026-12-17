import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { mapOdds } from "../src/lib/football/espn-odds.ts";
import type { Match, MatchOdds } from "../src/lib/football/types.ts";
import {
  bestOdds,
  consensusProbability,
  expectedValue,
  isPriceValue,
  marketView,
  modelProbability,
  movement,
  pickProfit,
  rankPicks,
  selectionOf,
  settleOf,
} from "../src/lib/markets.ts";
import { brier, buildReport, type TrackedRow } from "../src/lib/performance.ts";
import { DC_RHO, fitRho, poisson, predict, ratingsFromResults, remainingShare } from "../src/lib/predict.ts";

const close = (a: number, b: number, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${a} ≈ ${b}`);
const fx = JSON.parse(readFileSync(new URL("./fixtures/espn-odds.json", import.meta.url), "utf8"));

// ---------- cuotas de ESPN ----------

test("ESPN en vivo: con el mercado cerrado (OFF) NO se usan las cuotas pre-partido", () => {
  assert.equal(mapOdds(1, [fx.live], "live"), null);
});

test("ESPN cierre: en un partido en juego se recupera la cuota de cierre", () => {
  const o = mapOdds(1, [fx.live], "closing")!;
  const b = bestOdds(o);
  close(b.home!.odd, 2.25); // +125
  close(b.away!.odd, 3.15); // +215
  close(b.home!.open!, 2.3); // +130
});

test("ESPN pre-partido: DraftKings + Bet365, apertura y hándicap", () => {
  const o = mapOdds(7, [fx.draftkings, fx.bet365], "pre")!;
  assert.deepEqual(o.bookmakers.map((b) => b.name), ["DraftKings", "Bet 365"]);
  const b = bestOdds(o);
  assert.equal(b.home!.count, 2, "1X2 de las dos casas");
  close(b.home!.odd, 1.95); // DraftKings −105 = 1.95, Bet365 10/11 = 1.909 → mejor DraftKings
  assert.equal(b.home!.bookmaker, "DraftKings");
  close(b.home!.open!, 1.77); // abrió −130
  assert.ok(b["1X"] && b["X2"], "doble oportunidad de Bet365");
  assert.ok(b["ou:3:over"], "línea asiática de goles 3 de Bet365");
  assert.ok(b["ah:-0.5:home"] && b["ah:0.5:away"], "spread de DraftKings como hándicap asiático");
  assert.ok(b.over25 && !b.over25.open, "la apertura era o3.5: no se mezcla con la línea 2.5");
});

test("cuotas fraccionarias y americanas", () => {
  const o = mapOdds(7, [fx.bet365], "pre")!;
  const dc = o.bookmakers[0].markets.find((m) => m.name === "Double Chance")!;
  close(dc.values.find((v) => v.label === "Home/Away")!.odd, 1.25); // 1/4
});

// ---------- selecciones con línea ----------

test("selectionOf reconoce líneas fijas, asiáticas y hándicaps", () => {
  assert.equal(selectionOf("Goals Over/Under", "Over 2.5"), "over25");
  assert.equal(selectionOf("Goals Over/Under", "Under 3"), "ou:3:under");
  assert.equal(selectionOf("Goals Over/Under", "Over 2.75"), "ou:2.75:over");
  assert.equal(selectionOf("Asian Handicap", "Home -0.5"), "ah:-0.5:home");
  assert.equal(selectionOf("Asian Handicap", "Away +1"), "ah:1:away");
  assert.equal(selectionOf("Asian Handicap", "Away 0.3"), null, "línea inválida");
});

test("hándicap asiático: −0.5 = gana local; 0 = empate devuelve; cuartos a medias", () => {
  const p = predict({ home: 1.7, away: 1.0 });
  close(modelProbability(p, "ah:-0.5:home"), p.home, 1e-5);
  const dnb = settleOf(p, "ah:0:home");
  close(dnb.A, p.home, 1e-5);
  close(dnb.B, p.away, 1e-5);
  // −0.25: la mitad a 0 y la mitad a −0.5 → con empate se pierde media apuesta
  close(pickProfit("ah:-0.25:home", 2, 1, 1), -0.5);
  close(pickProfit("ah:-0.25:home", 2, 2, 1), 1);
  close(pickProfit("ou:2.75:over", 2, 2, 1), 0.5, 1e-9); // 3 goles: gana la mitad a 2.5 y devuelve la de 3
  close(pickProfit("ou:3:under", 1.9, 2, 1), 0);
  // valor esperado coherente: cuota justa → EV 0
  const fair = 1 / modelProbability(p, "ah:-0.75:home");
  close(expectedValue(p, "ah:-0.75:home", fair), 0, 1e-9);
});

test("la matriz de marcadores suma 1 y cuadra con el 1X2", () => {
  const p = predict({ home: 1.4, away: 1.2 });
  close(p.scores.reduce((s, x) => s + x.p, 0), 1, 1e-6);
  close(p.scores.filter((x) => x.home > x.away).reduce((s, x) => s + x.p, 0), p.home, 1e-6);
});

// ---------- valor ----------

const odds2 = (home: [number, number], draw: [number, number], away: [number, number]): MatchOdds => ({
  fixtureId: 1,
  bookmakers: [0, 1].map((i) => ({
    id: i,
    name: `Casa ${i}`,
    markets: [{ id: 1, name: "Match Winner", values: [{ label: "Home", odd: home[i] }, { label: "Draw", odd: draw[i] }, { label: "Away", odd: away[i] }] }],
  })),
});

test("mejor precio: una casa paga por encima del consenso sin margen", () => {
  const o = odds2([2.0, 2.3], [3.4, 3.3], [3.8, 3.6]);
  const best = bestOdds(o);
  const cons = consensusProbability(best, "home")!;
  assert.ok(cons > 0.4 && cons < 0.5);
  const p = predict({ home: 1.4, away: 1.2 });
  const home = rankPicks(p, o).find((x) => x.key === "home")!;
  assert.ok(home.priceEdge! > 0.02, `priceEdge=${home.priceEdge}`);
  assert.ok(isPriceValue(home));
  assert.equal(home.books, 2);
  assert.ok(home.stake !== undefined && home.stake >= 0 && home.stake <= 0.05);
});

test("rankPicks separa la ventaja del modelo solo", () => {
  const o = odds2([2.0, 2.0], [3.4, 3.4], [3.8, 3.8]);
  const model = predict({ home: 2.2, away: 0.8 });
  const final = predict({ home: 1.5, away: 1.1 });
  const home = rankPicks(final, o, model).find((x) => x.key === "home")!;
  assert.ok(home.modelEdge! > home.edge!, "el modelo solo ve más valor que el pronóstico mezclado");
});

test("movimiento del mercado desde la apertura", () => {
  const o: MatchOdds = {
    fixtureId: 1,
    bookmakers: [{ id: 1, name: "DK", markets: [{ id: 1, name: "Match Winner", values: [{ label: "Home", odd: 1.95, open: 1.77 }, { label: "Draw", odd: 3.85, open: 4.1 }, { label: "Away", odd: 3.6, open: 3.95 }] }] }],
  };
  const mv = movement(o)!;
  assert.ok(mv.home < 0, "el local abrió más favorito");
  assert.equal(marketView({ ...o, live: true }), null, "en vivo no hay vista de mercado");
});

// ---------- modelo ----------

test("en vivo: el 2º tiempo pesa más y una roja hunde al que la recibe", () => {
  close(remainingShare(0), 1);
  close(remainingShare(45), 0.55);
  close(remainingShare(90), 0);
  const even = predict({ home: 1.4, away: 1.4 }, { live: { home: 0, away: 0, minute: 30 } });
  const red = predict({ home: 1.4, away: 1.4 }, { live: { home: 0, away: 0, minute: 30, redHome: 1 } });
  assert.ok(red.home < even.home - 0.05, `${red.home} vs ${even.home}`);
  assert.ok(red.away > even.away + 0.05);
});

test("ρ de Dixon-Coles: por defecto con pocos datos, más negativo en una liga empatadora", () => {
  assert.equal(fitRho([]), DC_RHO);
  // liga simulada: λ 1.2 / 1.0 pero muchos 0-0 y 1-1 de más
  const games: { gh: number; ga: number; w: number; lh: number; la: number }[] = [];
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const draw = (l: number) => {
    let k = 0, c = poisson(0, l);
    const u = rnd();
    while (u > c && k < 10) c += poisson(++k, l);
    return k;
  };
  for (let i = 0; i < 400; i++) {
    const extra = rnd() < 0.12;
    games.push({ gh: extra ? 1 : draw(1.2), ga: extra ? 1 : draw(1.0), w: 1, lh: 1.2, la: 1.0 });
  }
  assert.ok(fitRho(games) < DC_RHO, `ρ=${fitRho(games)}`);
});

const fin = (id: number, h: number, a: number, gh: number, ga: number, days: number, short = "FT", regular: Match["regular"] = null): Match => ({
  id,
  date: "",
  timestamp: Math.floor(Date.now() / 1000) - days * 86400,
  status: { short, long: "", phase: "finished", elapsed: 90 },
  league: { id: 1, name: "L", country: "", season: 2026 },
  home: { id: h, name: `T${h}` },
  away: { id: a, name: `T${a}` },
  goals: { home: gh, away: ga },
  regular,
});

test("prórroga: se usa el marcador de los 90'", () => {
  const base = Array.from({ length: 30 }, (_, i) => fin(i + 100, 1 + (i % 4), 1 + ((i + 1) % 4), 1, 1, 10 + i));
  const withReg = ratingsFromResults([...base, fin(1, 1, 2, 5, 1, 1, "AET", { home: 1, away: 1 })]);
  const plain = ratingsFromResults([...base, fin(1, 1, 2, 1, 1, 1)]);
  close(withReg.teams.get(1)!.attack, plain.teams.get(1)!.attack, 1e-9);
});

// ---------- rendimiento ----------

test("reporte: Brier, ROI y CLV", () => {
  close(brier({ home: 1, draw: 0, away: 0 }, 2, 0), 0);
  const probs = { home: 0.5, draw: 0.3, away: 0.2, over25: 0.5, btts: 0.5, lh: 1.5, la: 1 };
  const row = (id: number, h: number, a: number): TrackedRow => ({
    fixtureId: id,
    leagueId: 39,
    kickoff: new Date(2026, 11, id).toISOString(),
    home: "A",
    away: "B",
    probs: { model: probs, final: probs, market: { home: 0.45, draw: 0.3, away: 0.25 } },
    picks: [{ key: "home", market: "1X2", label: "1", signal: "valor", odd: 2.2, prob: 0.5, at: "" }],
    resultHome: h,
    resultAway: a,
    status: "ok",
    closing: { market: { home: 0.48, draw: 0.3, away: 0.22 }, fair: { home: 0.48 } },
  });
  const r = buildReport([row(1, 2, 0), row(2, 0, 1), { ...row(3, 0, 0), status: null, resultHome: null, resultAway: null }]);
  assert.equal(r.settled, 2);
  assert.equal(r.pending, 1);
  close(r.signals.valor.profit, 1.2 - 1);
  close(r.signals.valor.roi!, 0.1);
  close(r.signals.valor.clv!, 2.2 * 0.48 - 1);
  assert.equal(r.byLeague[0].n, 2);
});

test("mezcla: usa el total del mercado aunque la línea sea 4.5", async () => {
  const { blendWithMarket } = await import("../src/lib/predict.ts");
  const lambda = { home: 3.6, away: 0.9 };
  const market = { home: 0.85, draw: 0.09, away: 0.06, over: { line: "4.5", p: 0.495 }, source: "DK" };
  const b = blendWithMarket(lambda, market);
  const model = predict(lambda);
  const over45 = (p: ReturnType<typeof predict>) => p.scores.filter((s) => s.home + s.away > 4.5).reduce((x, s) => x + s.p, 0);
  const target = 0.6 * 0.495 + 0.4 * over45(model);
  assert.ok(Math.abs(over45(b) - target) < 0.02, `over4.5 ${over45(b)} vs objetivo ${target}`);
});

// ---------- modelo vs mercado ----------
import { blendWithMarket as blendMk } from "../src/lib/predict.ts";
import { isValue as isValueMk, rankPicks as rankPicksMk } from "../src/lib/markets.ts";

const oddsCityHull: MatchOdds = {
  fixtureId: 9,
  bookmakers: [
    { id: 1, name: "A", markets: [
      { id: 1, name: "Match Winner", values: [{ label: "Home", odd: 1.3 }, { label: "Draw", odd: 6.0 }, { label: "Away", odd: 9.5 }] },
      { id: 12, name: "Double Chance", values: [{ label: "Draw/Away", odd: 3.75 }] },
    ] },
  ],
};

test("si el modelo contradice fuerte al mercado, no se marca valor ni stake", () => {
  const market = { home: 0.75, draw: 0.15, away: 0.1, source: "A" };
  const p = blendMk({ home: 1.4, away: 1.3 }, market); // la estadística sola ve un partido parejo
  const picks = rankPicksMk(p, oddsCityHull);
  const x2 = picks.find((pk) => pk.key === "X2")!;
  assert.ok(x2.edge! > 0.05, `la ventaja bruta existe (${x2.edge})`);
  assert.equal(x2.distrust, true);
  assert.equal(isValueMk(x2), false);
  assert.equal(x2.stake, 0);
});

test("si modelo y mercado coinciden, la ventaja sí cuenta", () => {
  const market = { home: 0.5, draw: 0.27, away: 0.23, source: "A" };
  const p = blendMk({ home: 1.6, away: 1.1 }, market);
  const picks = rankPicksMk(p, { fixtureId: 1, bookmakers: [{ id: 1, name: "A", markets: [{ id: 1, name: "Match Winner", values: [{ label: "Home", odd: 2.3 }, { label: "Draw", odd: 3.6 }, { label: "Away", odd: 4.2 }] }] }] });
  const home = picks.find((pk) => pk.key === "home")!;
  assert.equal(home.distrust, undefined);
  assert.equal(isValueMk(home), home.edge! >= 0.05 && home.prob >= 0.3);
});

test("la confianza baja cuando modelo y mercado chocan", () => {
  const calm = blendMk({ home: 2.2, away: 0.7 }, { home: 0.68, draw: 0.19, away: 0.13, source: "A" });
  const clash = blendMk({ home: 1.4, away: 1.3 }, { home: 0.75, draw: 0.15, away: 0.1, source: "A" });
  assert.ok(clash.confidenceScore < calm.confidenceScore, `${clash.confidenceScore} < ${calm.confidenceScore}`);
  assert.notEqual(clash.confidence, "alta");
});
