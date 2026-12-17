import { addDays, isoDate } from "../dates";
import { predict } from "../predict";
import { leagueById } from "./leagues";
import type { FootballProvider, TeamSearchResult } from "./provider";
import type { Match, MatchDetail, MatchEvent, MatchOdds, Split, StandingRow, StatRow, TeamInfo } from "./types";

/**
 * Modo demostración: una temporada simulada y determinista.
 * Los equipos son reales pero TODOS los resultados, estadísticas y cuotas son inventados.
 */

const TEAMS: Record<number, string[]> = {
  39: ["Arsenal", "Liverpool", "Manchester City", "Chelsea", "Newcastle", "Aston Villa", "Tottenham", "Manchester United", "Brighton", "West Ham"],
  140: ["Real Madrid", "Barcelona", "Atlético Madrid", "Athletic Club", "Villarreal", "Real Sociedad", "Real Betis", "Girona", "Sevilla", "Valencia"],
  135: ["Inter", "Napoli", "Juventus", "AC Milan", "Atalanta", "Roma", "Lazio", "Bologna", "Fiorentina", "Torino"],
  239: ["Atlético Nacional", "Millonarios", "Junior", "América de Cali", "Independiente Santa Fe", "Deportes Tolima", "Independiente Medellín", "Deportivo Cali", "Once Caldas", "Deportivo Pasto"],
  262: ["América", "Toluca", "Cruz Azul", "Tigres UANL", "Monterrey", "Guadalajara", "Pumas UNAM", "Pachuca", "León", "Santos Laguna"],
  128: ["River Plate", "Boca Juniors", "Racing Club", "Vélez Sarsfield", "Estudiantes", "Talleres", "Independiente", "San Lorenzo", "Rosario Central", "Lanús"],
  71: ["Flamengo", "Palmeiras", "Botafogo", "São Paulo", "Fluminense", "Atlético Mineiro", "Internacional", "Corinthians", "Grêmio", "Cruzeiro"],
};
const LEAGUE_IDS = Object.keys(TEAMS).map(Number);
const ROUNDS_PLAYED = 14;
const BOOKS = ["Casa A", "Casa B", "Casa C"];

// ---------- RNG determinista ----------
function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function poissonSample(r: () => number, lambda: number) {
  const L = Math.exp(-lambda);
  let k = 0, p = 1;
  do { k++; p *= r(); } while (p > L);
  return k - 1;
}

// ---------- equipos ----------
interface MockTeam { id: number; name: string; leagueId: number; attack: number; defence: number }
const teams: MockTeam[] = LEAGUE_IDS.flatMap((lid) =>
  TEAMS[lid].map((name, i) => {
    const r = rng(hash(`team:${lid}:${i}`));
    return { id: lid * 1000 + i + 1, name, leagueId: lid, attack: 1.32 - i * 0.055 + (r() - 0.5) * 0.12, defence: 0.74 + i * 0.05 + (r() - 0.5) * 0.1 };
  }),
);
const teamById = new Map(teams.map((t) => [t.id, t]));

function trueLambda(h: MockTeam, a: MockTeam) {
  return { home: Math.max(0.2, 1.42 * h.attack * a.defence), away: Math.max(0.15, 1.12 * a.attack * h.defence) };
}

// ---------- calendario (método del círculo, ida y vuelta) ----------
function schedule(ids: number[]) {
  const n = ids.length;
  const arr = [...ids];
  const rounds: [number, number][][] = [];
  for (let r = 0; r < n - 1; r++) {
    const pairs: [number, number][] = [];
    for (let i = 0; i < n / 2; i++) {
      const a = arr[i], b = arr[n - 1 - i];
      pairs.push(r % 2 === 0 ? [a, b] : [b, a]);
    }
    rounds.push(pairs);
    arr.splice(1, 0, arr.pop()!);
  }
  return [...rounds, ...rounds.map((p) => p.map(([a, b]) => [b, a] as [number, number]))];
}

interface Sim {
  match: Match;
  goalsTimeline: { minute: number; side: "home" | "away" }[];
  cards: { minute: number; side: "home" | "away"; red: boolean }[];
  kickoff: number; // ms
  round: number;
}

const OFFSETS = [-260, -150, -100, -70, -44, -18, 20, 65, 125, 190, 260, 330];

function statusAt(kickoff: number, now: number): { short: string; long: string; phase: Match["status"]["phase"]; elapsed: number | null } {
  const m = Math.floor((now - kickoff) / 60000);
  if (m < 0) return { short: "NS", long: "No ha comenzado", phase: "upcoming", elapsed: null };
  if (m <= 45) return { short: "1H", long: "Primer tiempo", phase: "live", elapsed: Math.max(1, m) };
  if (m <= 60) return { short: "HT", long: "Descanso", phase: "live", elapsed: 45 };
  if (m <= 107) return { short: "2H", long: "Segundo tiempo", phase: "live", elapsed: Math.min(90, m - 15) };
  return { short: "FT", long: "Finalizado", phase: "finished", elapsed: 90 };
}

function build(today: string, anchor: number, now: number) {
  const sims: Sim[] = [];
  let todayIdx = 0;
  for (const lid of LEAGUE_IDS) {
    const ids = teams.filter((t) => t.leagueId === lid).map((t) => t.id);
    const league = leagueById(lid)!;
    schedule(ids).forEach((pairs, ri) => {
      const round = ri + 1;
      pairs.forEach(([hid, aid], pi) => {
        const id = hash(`m:${lid}:${round}:${pi}`) % 9_000_000 + 1_000_000;
        let kickoff: number;
        let date: string;
        if (round <= ROUNDS_PLAYED) {
          date = addDays(today, -(ROUNDS_PLAYED + 1 - round) * 4);
          kickoff = Date.parse(`${date}T${String(17 + (pi % 4)).padStart(2, "0")}:00:00Z`);
        } else if (round === ROUNDS_PLAYED + 1) {
          date = today;
          kickoff = anchor + OFFSETS[todayIdx++ % OFFSETS.length] * 60000;
        } else {
          date = addDays(today, round - ROUNDS_PLAYED - 1);
          kickoff = Date.parse(`${date}T${String(17 + (pi % 5)).padStart(2, "0")}:00:00Z`);
        }
        const h = teamById.get(hid)!, a = teamById.get(aid)!;
        const r = rng(id);
        const lam = trueLambda(h, a);
        const gh = poissonSample(r, lam.home), ga = poissonSample(r, lam.away);
        const timeline = [
          ...Array.from({ length: gh }, () => ({ minute: 1 + Math.floor(r() * 90), side: "home" as const })),
          ...Array.from({ length: ga }, () => ({ minute: 1 + Math.floor(r() * 90), side: "away" as const })),
        ].sort((x, y) => x.minute - y.minute);
        const cards = Array.from({ length: 2 + Math.floor(r() * 5) }, () => ({
          minute: 5 + Math.floor(r() * 85),
          side: (r() < 0.5 ? "home" : "away") as "home" | "away",
          red: r() < 0.05,
        })).sort((x, y) => x.minute - y.minute);

        const st = round <= ROUNDS_PLAYED ? statusAt(0, Number.MAX_SAFE_INTEGER) : statusAt(kickoff, now);
        const upTo = st.phase === "finished" ? 99 : st.phase === "live" ? (st.elapsed ?? 0) : -1;
        const scored = timeline.filter((g) => g.minute <= upTo);
        const ht = timeline.filter((g) => g.minute <= 45);
        const started = st.phase !== "upcoming";

        sims.push({
          kickoff,
          round,
          goalsTimeline: timeline,
          cards,
          match: {
            id,
            date: new Date(kickoff).toISOString(),
            timestamp: Math.floor(kickoff / 1000),
            status: st,
            league: { id: lid, name: league.name, country: league.country, logo: null, round: `Fecha ${round}`, season: new Date().getUTCFullYear() },
            home: { id: h.id, name: h.name, logo: null },
            away: { id: a.id, name: a.name, logo: null },
            goals: started
              ? { home: scored.filter((g) => g.side === "home").length, away: scored.filter((g) => g.side === "away").length }
              : { home: null, away: null },
            halftime:
              st.phase === "finished" || (st.elapsed ?? 0) >= 45
                ? { home: ht.filter((g) => g.side === "home").length, away: ht.filter((g) => g.side === "away").length }
                : undefined,
            venue: `Estadio de ${h.name}`,
            referee: null,
          },
        });
      });
    });
  }
  return { sims, byId: new Map(sims.map((s) => [s.match.id, s])) };
}

let memo: { key: string; data: ReturnType<typeof build> } | null = null;
function world() {
  const now = Date.now();
  const today = isoDate(new Date(now));
  const anchor = Math.floor(now / 7_200_000) * 7_200_000;
  const minute = Math.floor(now / 60000);
  const key = `${today}:${anchor}:${minute}`;
  if (!memo || memo.key !== key) memo = { key, data: build(today, anchor, now) };
  return { ...memo.data, today };
}

function statsFor(s: Sim): StatRow[] {
  const m = s.match;
  if (m.status.phase === "upcoming") return [];
  const f = Math.min(1, (m.status.elapsed ?? 90) / 90);
  const h = teamById.get(m.home.id)!, a = teamById.get(m.away.id)!;
  const lam = trueLambda(h, a);
  const r = rng(m.id + 7);
  const n = (base: number) => Math.max(0, Math.round(base * f + (r() - 0.5) * 2 * f));
  const poss = Math.round(Math.min(68, Math.max(32, 50 + (h.attack - a.attack) * 30 + (r() - 0.5) * 8)));
  const shotsH = n(lam.home * 7 + 4), shotsA = n(lam.away * 7 + 3);
  const sotH = Math.max(m.goals.home ?? 0, Math.round(shotsH * (0.3 + r() * 0.15)));
  const sotA = Math.max(m.goals.away ?? 0, Math.round(shotsA * (0.3 + r() * 0.15)));
  const upTo = m.status.elapsed ?? 90;
  const cardsUpTo = s.cards.filter((c) => c.minute <= upTo);
  const passesH = n(poss * 9), passesA = n((100 - poss) * 9);
  return [
    { type: "Ball Possession", home: poss, away: 100 - poss, percent: true },
    { type: "expected_goals", home: +(lam.home * f * (0.8 + r() * 0.4)).toFixed(2), away: +(lam.away * f * (0.8 + r() * 0.4)).toFixed(2) },
    { type: "Total Shots", home: shotsH, away: shotsA },
    { type: "Shots on Goal", home: sotH, away: sotA },
    { type: "Corner Kicks", home: n(lam.home * 2.6 + 2), away: n(lam.away * 2.6 + 1.5) },
    { type: "Fouls", home: n(11), away: n(12) },
    { type: "Offsides", home: n(2), away: n(2) },
    { type: "Yellow Cards", home: cardsUpTo.filter((c) => c.side === "home" && !c.red).length, away: cardsUpTo.filter((c) => c.side === "away" && !c.red).length },
    { type: "Red Cards", home: cardsUpTo.filter((c) => c.side === "home" && c.red).length, away: cardsUpTo.filter((c) => c.side === "away" && c.red).length },
    { type: "Goalkeeper Saves", home: Math.max(0, sotA - (m.goals.away ?? 0)), away: Math.max(0, sotH - (m.goals.home ?? 0)) },
    { type: "Total passes", home: passesH, away: passesA },
    { type: "Passes %", home: Math.round(78 + (h.attack - 1) * 20 + r() * 6), away: Math.round(76 + (a.attack - 1) * 20 + r() * 6), percent: true },
  ];
}

function eventsFor(s: Sim): MatchEvent[] {
  const m = s.match;
  if (m.status.phase === "upcoming") return [];
  const upTo = m.status.phase === "finished" ? 99 : (m.status.elapsed ?? 0);
  const goals: MatchEvent[] = s.goalsTimeline
    .filter((g) => g.minute <= upTo)
    .map((g) => ({ minute: g.minute, side: g.side, type: "Goal", detail: "Normal Goal", player: null }));
  const cards: MatchEvent[] = s.cards
    .filter((c) => c.minute <= upTo)
    .map((c) => ({ minute: c.minute, side: c.side, type: "Card", detail: c.red ? "Red Card" : "Yellow Card", player: null }));
  return [...goals, ...cards].sort((a, b) => a.minute - b.minute);
}

function oddsFor(s: Sim): MatchOdds | null {
  const m = s.match;
  if (m.status.phase === "finished") return null;
  const h = teamById.get(m.home.id)!, a = teamById.get(m.away.id)!;
  const live = m.status.phase === "live";
  const p = predict(trueLambda(h, a), {
    live: live ? { home: m.goals.home ?? 0, away: m.goals.away ?? 0, minute: m.status.elapsed ?? 0 } : null,
  });
  const books = live ? ["Mercado en vivo"] : BOOKS;
  return {
    fixtureId: m.id,
    live,
    updatedAt: new Date().toISOString(),
    bookmakers: books.map((name, bi) => {
      const r = rng(m.id * 31 + bi);
      const price = (prob: number) => {
        const noisy = Math.min(0.97, Math.max(0.02, prob * (1 + (r() - 0.5) * 0.14)));
        return Math.max(1.01, +(1 / (noisy * 1.065)).toFixed(2)); // ~6.5% de margen
      };
      return {
        id: bi + 1,
        name,
        markets: [
          { id: 1, name: "Match Winner", values: [{ label: "Home", odd: price(p.home) }, { label: "Draw", odd: price(p.draw) }, { label: "Away", odd: price(p.away) }] },
          { id: 12, name: "Double Chance", values: [{ label: "Home/Draw", odd: price(p.home + p.draw) }, { label: "Home/Away", odd: price(p.home + p.away) }, { label: "Draw/Away", odd: price(p.draw + p.away) }] },
          {
            id: 5,
            name: "Goals Over/Under",
            values: (["1.5", "2.5", "3.5"] as const).flatMap((l) => [
              { label: `Over ${l}`, odd: price(p.over[l]) },
              { label: `Under ${l}`, odd: price(1 - p.over[l]) },
            ]),
          },
          { id: 8, name: "Both Teams Score", values: [{ label: "Yes", odd: price(p.btts) }, { label: "No", odd: price(1 - p.btts) }] },
        ],
      };
    }),
  };
}

const empty = (): Split => ({ played: 0, win: 0, draw: 0, lose: 0, gf: 0, ga: 0 });

function standingsFor(leagueId: number): StandingRow[] {
  const { sims } = world();
  const rows = new Map<number, StandingRow & { results: string[] }>();
  for (const t of teams.filter((x) => x.leagueId === leagueId)) {
    rows.set(t.id, { rank: 0, team: { id: t.id, name: t.name, logo: null }, points: 0, goalsDiff: 0, form: "", all: empty(), home: empty(), away: empty(), results: [] });
  }
  const done = sims.filter((s) => s.match.league.id === leagueId && s.match.status.phase === "finished").sort((a, b) => a.kickoff - b.kickoff);
  for (const s of done) {
    const { home, away, goals } = s.match;
    const gh = goals.home ?? 0, ga = goals.away ?? 0;
    for (const [id, gf, gc, side] of [[home.id, gh, ga, "home"], [away.id, ga, gh, "away"]] as const) {
      const row = rows.get(id)!;
      const res = gf > gc ? "W" : gf === gc ? "D" : "L";
      for (const sp of [row.all, row[side]]) {
        sp.played++;
        sp.gf += gf;
        sp.ga += gc;
        if (res === "W") sp.win++;
        else if (res === "D") sp.draw++;
        else sp.lose++;
      }
      row.results.push(res);
    }
  }
  const list = [...rows.values()].map((r) => ({
    ...r,
    points: r.all.win * 3 + r.all.draw,
    goalsDiff: r.all.gf - r.all.ga,
    form: r.results.slice(-5).join(""),
  }));
  list.sort((a, b) => b.points - a.points || b.goalsDiff - a.goalsDiff || b.all.gf - a.all.gf);
  return list.map(({ results: _r, ...r }, i) => ({
    ...r,
    rank: i + 1,
    description: i < 2 ? "Clasificación internacional" : i >= list.length - 1 ? "Descenso" : null,
  }));
}

const delay = <T,>(v: T) => Promise.resolve(v);

export const mockProvider: FootballProvider = {
  kind: "demo",
  liveMatches: async () => world().sims.filter((s) => s.match.status.phase === "live").map((s) => s.match),
  matchesByDate: async (date) => {
    const { sims, today } = world();
    const round = (() => {
      for (let r = 1; r <= 18; r++) {
        const d = r <= ROUNDS_PLAYED ? addDays(today, -(ROUNDS_PLAYED + 1 - r) * 4) : addDays(today, r - ROUNDS_PLAYED - 1);
        if (d === date) return r;
      }
      return -1;
    })();
    return sims.filter((s) => s.round === round).map((s) => s.match).sort((a, b) => a.timestamp - b.timestamp);
  },
  matchDetail: async (id): Promise<MatchDetail | null> => {
    const s = world().byId.get(id);
    return s ? { match: s.match, stats: statsFor(s), events: eventsFor(s) } : null;
  },
  matchOdds: async (match) => {
    const s = world().byId.get(match.id);
    return s ? oddsFor(s) : null;
  },
  oddsByDate: async (date) => {
    const matches = await mockProvider.matchesByDate(date);
    const { byId } = world();
    return matches.map((m) => oddsFor(byId.get(m.id)!)).filter((x): x is MatchOdds => !!x);
  },
  standings: async (leagueId) => (TEAMS[leagueId] ? standingsFor(leagueId) : []),
  teamSeasonMatches: async (teamId) =>
    world().sims.filter((s) => s.match.home.id === teamId || s.match.away.id === teamId).map((s) => s.match),
  leagueResults: async (leagueId) =>
    world().sims.filter((s) => s.match.league.id === leagueId && s.match.status.phase === "finished").map((s) => s.match),
  team: async (teamId): Promise<TeamInfo | null> => {
    const t = teamById.get(teamId);
    return t ? { id: t.id, name: t.name, logo: null, country: leagueById(t.leagueId)?.country, venue: `Estadio de ${t.name}` } : null;
  },
  teamLeague: async (teamId) => delay(teamById.get(teamId)?.leagueId ?? null),
  searchTeams: async (q): Promise<TeamSearchResult[]> => {
    const s = q.trim().toLowerCase();
    if (s.length < 2) return [];
    return teams
      .filter((t) => t.name.toLowerCase().includes(s))
      .slice(0, 20)
      .map((t) => ({ id: t.id, name: t.name, logo: null, country: leagueById(t.leagueId)?.country, leagueId: t.leagueId }));
  },
};

export const MOCK_LEAGUE_IDS = LEAGUE_IDS;
