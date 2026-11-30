import assert from "node:assert/strict";
import { test } from "node:test";
import { expectedGoals, formFactor, leagueBaseline, poisson, predict, strengthFromRow } from "../src/lib/predict.ts";
import { bestOdds, isValue, rankPicks, selectionOf } from "../src/lib/markets.ts";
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
  // P(0-0) = e^-λh · e^-λa
  const zero = p.topScores.find((s) => s.home === 0 && s.away === 0);
  if (zero) close(zero.p, Math.exp(-1.6) * Math.exp(-1.1), 1e-4);
});

test("en vivo: ir ganando 2-0 al 85' es casi seguro", () => {
  const p = predict({ home: 1.3, away: 1.3 }, { live: { home: 2, away: 0, minute: 85 } });
  assert.ok(p.home > 0.95, `P(local)=${p.home}`);
  assert.ok(p.over["1.5"] > 0.999, "ya hay 2 goles");
  assert.equal(p.btts < 0.2, true);
});

test("forma: WWWWW sube, LLLLL baja", () => {
  assert.ok(formFactor("WWWWW") > 1);
  assert.ok(formFactor("LLLLL") < 1);
  assert.equal(formFactor(null), 1);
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
