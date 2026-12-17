import assert from "node:assert/strict";
import { test } from "node:test";
import { blendWithMarket, expectedGoals, formFactor, leagueBaseline, poisson, predict, ratingsFromResults, strengthFromRow, unknownRating } from "../src/lib/predict.ts";
import { bestOdds, isValue, marketView, rankPicks, selectionOf } from "../src/lib/markets.ts";
import { teamAggregates } from "../src/lib/team-analytics.ts";
import type { Match, MatchOdds, StandingRow } from "../src/lib/football/types.ts";

const close = (a: number, b: number, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${a} ≈ ${b}`);

test("poisson suma 1", () => {
  let s = 0;
  for (let k = 0; k < 30; k++) s += poisson(k, 1.7);
  close(s, 1);
});

test("1X2 y over/under suman 1 y son coherentes", () => {
  const p = predict({ home: 1.6, away: 1.1 });
  close(p.home + p.draw + p.away, 1);
  assert.ok(p.home > p.away, "el local con más λ es favorito");
  assert.ok(p.over["1.5"] > p.over["2.5"] && p.over["2.5"] > p.over["3.5"]);
  // Dixon-Coles: el 0-0 sale algo más probable que en un Poisson puro
  const zero = p.topScores.find((s) => s.home === 0 && s.away === 0);
  if (zero) assert.ok(zero.p > Math.exp(-1.6) * Math.exp(-1.1));
});

test("en vivo: ir ganando 2-0 al 85' es casi seguro", () => {
  const p = predict({ home: 1.3, away: 1.3 }, { live: { home: 2, away: 0, minute: 85 } });
  assert.ok(p.home > 0.95, `P(local)=${p.home}`);
  assert.ok(p.over["1.5"] > 0.999, "ya hay 2 goles");
  assert.equal(p.btts < 0.2, true);
});

test("forma: WWWWW sube, LLLLL baja, y pesa poco", () => {
  assert.ok(formFactor("WWWWW") > 0 && formFactor("WWWWW") < 0.06);
  assert.ok(formFactor("LLLLL") < 0 && formFactor("LLLLL") > -0.06);
  assert.equal(formFactor(null), 0);
});

const row = (id: number, hp: number, hgf: number, hga: number, ap: number, agf: number, aga: number): StandingRow => ({
  rank: id, team: { id, name: `T${id}` }, points: 0, goalsDiff: 0, form: "",
  all: { played: hp + ap, win: 0, draw: 0, lose: 0, gf: hgf + agf, ga: hga + aga },
  home: { played: hp, win: 0, draw: 0, lose: 0, gf: hgf, ga: hga },
  away: { played: ap, win: 0, draw: 0, lose: 0, gf: agf, ga: aga },
});

test("equipo más goleador obtiene más goles esperados", () => {
  const rows = [row(1, 10, 30, 8, 10, 22, 10), row(2, 10, 10, 15, 10, 6, 20), row(3, 10, 15, 12, 10, 12, 15)];
  const base = leagueBaseline(rows);
  const strong = strengthFromRow(rows[0], base);
  const weak = strengthFromRow(rows[1], base);
  const xg = expectedGoals(strong, weak, base);
  assert.ok(xg.home > xg.away * 1.5, JSON.stringify(xg));
});

test("mercados: mapeo, mejor cuota y valor", () => {
  assert.equal(selectionOf("Match Winner", "Home"), "home");
  assert.equal(selectionOf("Goals Over/Under", "Over 2.5"), "over25");
  assert.equal(selectionOf("Both Teams Score", "Yes"), "bttsYes");
  assert.equal(selectionOf("Goals Over/Under First Half", "Over 0.5"), null);

  const odds: MatchOdds = {
    fixtureId: 1,
    bookmakers: [
      { id: 1, name: "A", markets: [{ id: 1, name: "Match Winner", values: [{ label: "Home", odd: 2.0 }, { label: "Draw", odd: 3.4 }, { label: "Away", odd: 3.8 }] }] },
      { id: 2, name: "B", markets: [{ id: 1, name: "Match Winner", values: [{ label: "Home", odd: 2.2 }, { label: "Draw", odd: 3.3 }, { label: "Away", odd: 3.6 }] }] },
    ],
  };
  const best = bestOdds(odds);
  assert.equal(best.home?.odd, 2.2);
  assert.equal(best.home?.bookmaker, "B");
  close(best.home!.avg, 2.1);

  const p = predict({ home: 2.0, away: 0.8 }); // local muy favorito (~65%)
  const home = rankPicks(p, odds).find((x) => x.key === "home")!;
  close(home.edge!, p.home * 2.2 - 1);
  assert.ok(isValue(home), `P=${p.home} edge=${home.edge}`);
});

test("agregados de equipo", () => {
  const mk = (id: number, h: number, a: number, gh: number, ga: number, t: number): Match => ({
    id, date: new Date(t * 1000).toISOString(), timestamp: t,
    status: { short: "FT", long: "", phase: "finished", elapsed: 90 },
    league: { id: 1, name: "L", country: "X", season: 2026 },
    home: { id: h, name: `T${h}` }, away: { id: a, name: `T${a}` },
    goals: { home: gh, away: ga },
  });
  const ms = [mk(1, 10, 20, 3, 1, 1), mk(2, 30, 10, 0, 0, 2), mk(3, 10, 40, 1, 2, 3)];
  const agg = teamAggregates(10, ms);
  assert.equal(agg.played, 3);
  assert.deepEqual(agg.form, ["L", "D", "W"]); // más reciente primero
  assert.equal(agg.gf, 4);
  assert.equal(agg.ga, 3);
  close(agg.over25Pct, 2 / 3);
  close(agg.cleanSheetPct, 1 / 3);
  assert.equal(agg.home.played, 2);
});

// ---------- realismo ----------

const DAY = 86400;
const NOW = Date.UTC(2026, 11, 17) / 1000;
let nextId = 1;
const game = (h: number, a: number, gh: number, ga: number, daysAgo: number): Match => ({
  id: nextId++, date: new Date((NOW - daysAgo * DAY) * 1000).toISOString(), timestamp: NOW - daysAgo * DAY,
  status: { short: "FT", long: "", phase: "finished", elapsed: 90 },
  league: { id: 1, name: "L", country: "X", season: 2026 },
  home: { id: h, name: `T${h}` }, away: { id: a, name: `T${a}` },
  goals: { home: gh, away: ga },
});

/** Liga de 10 equipos a doble vuelta: el 1 es el mejor, el 10 el peor (marcadores deterministas). */
function season(level = 0) {
  const ms: Match[] = [];
  let d = 200;
  for (let h = 1; h <= 10; h++) {
    for (let a = 1; a <= 10; a++) {
      if (h === a) continue;
      const diff = (a - h) / 3; // positivo si el local es mejor
      const gh = Math.max(0, Math.round(1.4 + diff * 0.6 + ((h * 7 + a * 3) % 3 === 0 ? 1 : 0)));
      const ga = Math.max(0, Math.round(1.1 - diff * 0.6 + ((h * 5 + a) % 4 === 0 ? 1 : 0)));
      ms.push(game(h, a, gh, ga, (d -= 2)));
    }
  }
  return ratingsFromResults(ms, level, NOW * 1000);
}

test("ratings: el mejor equipo de la tabla sale con mejor ataque y defensa", () => {
  const { teams } = season();
  assert.ok(teams.get(1)!.attack > teams.get(10)!.attack);
  assert.ok(teams.get(1)!.defence < teams.get(10)!.defence);
});

test("un equipo que viene perdiendo NO es favorito claro contra el líder, ni de local", () => {
  const { base, teams } = season();
  const weak = { ...teams.get(10)!, form: formFactor("LLLLD") };
  const p = predict(expectedGoals(weak, teams.get(1)!, base));
  assert.ok(p.home < 0.3, `P(colista gana)=${p.home}`);
  assert.ok(p.away > 0.45, `P(líder gana)=${p.away}`);
});

test("cruce entre ligas: un grande de Europa contra un equipo flojo de Colombia", () => {
  const eu = season(-0.22); // Ligue 1
  const co = season(-0.62); // Liga BetPlay
  const psg = eu.teams.get(1)!;
  const millos = { ...co.teams.get(8)!, form: formFactor("LLDLL") };
  const p = predict(expectedGoals(millos, psg, co.base)); // aunque el colombiano sea local
  assert.ok(p.away > 0.7, `P(grande)=${p.away}`);
  assert.ok(p.home < 0.12, `P(colombiano)=${p.home}`);
});

test("muestra pequeña: 2 goleadas no convierten a nadie en favorito al 80%", () => {
  const ms = [game(1, 2, 5, 0, 10), game(3, 1, 0, 4, 5), ...Array.from({ length: 12 }, (_, i) => game(4 + (i % 4), 8 + (i % 3), 1, 1, 30 + i))];
  const { base, teams } = ratingsFromResults(ms, 0, NOW * 1000);
  const p = predict(expectedGoals(teams.get(1)!, unknownRating(0), base));
  assert.ok(p.home < 0.75, `P=${p.home}`);
});

test("equipos parejos: el empate ronda 25-30%", () => {
  const p = predict({ home: 1.35, away: 1.15 });
  assert.ok(p.draw > 0.25 && p.draw < 0.32, `empate=${p.draw}`);
});

// ---------- mezcla con el mercado ----------

test("mercado: quita el margen de la casa", () => {
  const v = marketView({ fixtureId: 1, bookmakers: [{ id: 1, name: "DK", markets: [
    { id: 1, name: "Match Winner", values: [{ label: "Home", odd: 1.5 }, { label: "Draw", odd: 4.2 }, { label: "Away", odd: 6.5 }] },
    { id: 5, name: "Goals Over/Under", values: [{ label: "Over 2.5", odd: 1.8 }, { label: "Under 2.5", odd: 2.0 }] },
  ] }] })!;
  close(v.home + v.draw + v.away, 1);
  assert.ok(v.home > 0.6 && v.home < 1 / 1.5, `home=${v.home}`);
  assert.equal(v.over?.line, "2.5");
  close(v.over!.p, (1 / 1.8) / (1 / 1.8 + 1 / 2.0));
  assert.equal(marketView({ fixtureId: 1, live: true, bookmakers: [] }), null);
});

test("mezcla: 1X2 entre modelo y mercado, y todo coherente", () => {
  const market = { home: 0.76, draw: 0.15, away: 0.09, over: { line: "2.5" as const, p: 0.6 }, source: "DK" };
  const p = blendWithMarket({ home: 1.4, away: 1.2 }, market);
  const b = p.blend!;
  const target = 0.6 * market.home + 0.4 * b.model.home;
  assert.ok(Math.abs(p.home - target) < 0.02, `home=${p.home} objetivo=${target}`);
  close(p.home + p.draw + p.away, 1);
  assert.ok(p.home > b.model.home && p.home < market.home);
  assert.ok(p.lambdaHome > p.lambdaAway, "los goles esperados siguen al favorito");
});

test("mezcla: en vivo no se usan cuotas pre-partido", () => {
  const p = blendWithMarket({ home: 1.3, away: 1.3 }, { home: 0.8, draw: 0.1, away: 0.1, source: "DK" }, { live: { home: 0, away: 1, minute: 70 } });
  assert.equal(p.blend, undefined);
  assert.ok(p.away > 0.6);
});
