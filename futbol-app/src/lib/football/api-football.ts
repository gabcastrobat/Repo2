/* eslint-disable @typescript-eslint/no-explicit-any */
import { cached } from "./cache";
import { LEAGUE_IDS, LEAGUES, currentSeason, leagueById } from "./leagues";
import { type FootballProvider, ProviderError, type TeamSearchResult, phaseOf } from "./provider";
import type { BookmakerOdds, Match, MatchEvent, MatchOdds, Split, StandingRow, StatRow, TeamInfo } from "./types";

/**
 * Proveedor real: API-Football v3 (api-sports.io).
 * Docs: https://www.api-football.com/documentation-v3
 * Cada endpoint se cachea para cuidar la cuota diaria del plan.
 */
const BASE = process.env.API_FOOTBALL_BASE ?? "https://v3.football.api-sports.io";
const TZ = process.env.APP_TIMEZONE ?? "America/Bogota";
const LIVE_TTL = Number(process.env.LIVE_CACHE_SECONDS ?? 90);
const ODDS_MAX_PAGES = Number(process.env.ODDS_MAX_PAGES ?? 2);

const TTL = {
  live: LIVE_TTL,
  day: 10 * 60,
  detailLive: LIVE_TTL,
  detail: 6 * 60 * 60,
  odds: 30 * 60,
  standings: 6 * 60 * 60,
  team: 7 * 24 * 60 * 60,
  teamMatches: 3 * 60 * 60,
  search: 24 * 60 * 60,
};

async function api(path: string, params: Record<string, string | number>) {
  const key = process.env.API_FOOTBALL_KEY;
  if (!key) throw new ProviderError("Falta API_FOOTBALL_KEY");
  const url = new URL(path, BASE);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, String(v));

  const res = await fetch(url, { headers: { "x-apisports-key": key }, cache: "no-store" });
  if (!res.ok) throw new ProviderError(`API-Football respondió ${res.status}`);
  const json: any = await res.json();
  const errs = json.errors;
  const hasErr = errs && (Array.isArray(errs) ? errs.length > 0 : Object.keys(errs).length > 0);
  if (hasErr) throw new ProviderError(`API-Football: ${Object.values(errs).join("; ")}`);
  return json as { response: any[]; paging?: { current: number; total: number } };
}

function mapFixture(f: any): Match {
  return {
    id: f.fixture.id,
    date: f.fixture.date,
    timestamp: f.fixture.timestamp,
    status: {
      short: f.fixture.status.short,
      long: f.fixture.status.long,
      phase: phaseOf(f.fixture.status.short),
      elapsed: f.fixture.status.elapsed ?? null,
    },
    league: {
      id: f.league.id,
      name: f.league.name,
      country: f.league.country,
      logo: f.league.logo,
      round: f.league.round,
      season: f.league.season,
    },
    home: { id: f.teams.home.id, name: f.teams.home.name, logo: f.teams.home.logo },
    away: { id: f.teams.away.id, name: f.teams.away.name, logo: f.teams.away.logo },
    goals: { home: f.goals.home, away: f.goals.away },
    halftime: f.score?.halftime ?? undefined,
    venue: f.fixture.venue?.name ?? null,
    referee: f.fixture.referee ?? null,
  };
}

function parseStatValue(v: unknown): { n: number | null; percent: boolean } {
  if (v === null || v === undefined) return { n: null, percent: false };
  if (typeof v === "number") return { n: v, percent: false };
  const s = String(v);
  const percent = s.endsWith("%");
  const n = Number.parseFloat(s.replace("%", ""));
  return { n: Number.isFinite(n) ? n : null, percent };
}

function mapStats(f: any, homeId: number): StatRow[] {
  const blocks: any[] = f.statistics ?? [];
  const home = blocks.find((b) => b.team.id === homeId)?.statistics ?? [];
  const away = blocks.find((b) => b.team.id !== homeId)?.statistics ?? [];
  return home.map((s: any) => {
    const h = parseStatValue(s.value);
    const a = parseStatValue(away.find((x: any) => x.type === s.type)?.value);
    return { type: s.type, home: h.n, away: a.n, percent: h.percent || a.percent };
  });
}

function mapEvents(f: any, homeId: number): MatchEvent[] {
  return (f.events ?? []).map((e: any) => ({
    minute: e.time.elapsed,
    extra: e.time.extra,
    side: e.team.id === homeId ? "home" : "away",
    type: e.type,
    detail: e.detail,
    player: e.player?.name,
    assist: e.assist?.name,
  }));
}

function split(s: any): Split {
  return {
    played: s?.played ?? 0,
    win: s?.win ?? 0,
    draw: s?.draw ?? 0,
    lose: s?.lose ?? 0,
    gf: s?.goals?.for ?? 0,
    ga: s?.goals?.against ?? 0,
  };
}

function mapPrematchOdds(item: any): MatchOdds {
  return {
    fixtureId: item.fixture.id,
    updatedAt: item.update,
    bookmakers: (item.bookmakers ?? []).map(
      (b: any): BookmakerOdds => ({
        id: b.id,
        name: b.name,
        markets: (b.bets ?? []).map((bet: any) => ({
          id: bet.id,
          name: bet.name,
          values: (bet.values ?? [])
            .map((v: any) => ({ label: String(v.value), odd: Number(v.odd) }))
            .filter((v: any) => Number.isFinite(v.odd) && v.odd > 1),
        })),
      }),
    ),
  };
}

function mapLiveOdds(item: any): MatchOdds {
  return {
    fixtureId: item.fixture.id,
    updatedAt: item.update,
    live: true,
    bookmakers: [
      {
        id: 0,
        name: "Mercado en vivo",
        markets: (item.odds ?? []).map((bet: any) => ({
          id: bet.id,
          name: bet.name,
          values: (bet.values ?? [])
            .filter((v: any) => !v.suspended && (v.main === undefined || v.main === null || v.main === true))
            .map((v: any) => ({ label: v.handicap ? `${v.value} ${v.handicap}` : String(v.value), odd: Number(v.odd) }))
            .filter((v: any) => Number.isFinite(v.odd) && v.odd > 1),
        })),
      },
    ],
  };
}

const ours = (m: Match) => LEAGUE_IDS.has(m.league.id);

export const apiFootball: FootballProvider = {
  kind: "api-football",

  liveMatches() {
    return cached("af:live", TTL.live, async () => {
      const ids = LEAGUES.map((l) => l.id).join("-");
      const r = await api("/fixtures", { live: ids, timezone: TZ });
      return r.response.map(mapFixture).filter(ours);
    });
  },

  matchesByDate(date) {
    return cached(`af:date:${date}`, TTL.day, async () => {
      const r = await api("/fixtures", { date, timezone: TZ });
      return r.response.map(mapFixture).filter(ours).sort((a, b) => a.timestamp - b.timestamp);
    });
  },

  async matchDetail(id) {
    const load = async () => {
      const r = await api("/fixtures", { id, timezone: TZ });
      const f = r.response[0];
      if (!f) return null;
      const match = mapFixture(f);
      return { match, stats: mapStats(f, match.home.id), events: mapEvents(f, match.home.id) };
    };
    // Primero con TTL corto; si el partido ya terminó se guarda por más tiempo.
    const d = await cached(`af:fx:${id}`, TTL.detailLive, load);
    if (d && d.match.status.phase === "finished") return cached(`af:fx:done:${id}`, TTL.detail, async () => d);
    return d;
  },

  async matchOdds(match) {
    if (match.status.phase === "live") {
      const live = await cached(`af:odds:live:${match.id}`, TTL.live, async () => {
        const r = await api("/odds/live", { fixture: match.id });
        return r.response[0] ? mapLiveOdds(r.response[0]) : null;
      }).catch(() => null);
      if (live && live.bookmakers[0]?.markets.length) return live;
    }
    return cached(`af:odds:${match.id}`, TTL.odds, async () => {
      const r = await api("/odds", { fixture: match.id, timezone: TZ });
      return r.response[0] ? mapPrematchOdds(r.response[0]) : null;
    });
  },

  oddsByDate(date) {
    return cached(`af:odds:date:${date}:${ODDS_MAX_PAGES}`, TTL.odds, async () => {
      const out: MatchOdds[] = [];
      let page = 1;
      let total = 1;
      do {
        const r = await api("/odds", { date, timezone: TZ, page });
        for (const item of r.response) if (LEAGUE_IDS.has(item.league?.id)) out.push(mapPrematchOdds(item));
        total = r.paging?.total ?? 1;
        page++;
      } while (page <= total && page <= ODDS_MAX_PAGES);
      return out;
    });
  },

  standings(leagueId) {
    const league = leagueById(leagueId);
    if (!league) return Promise.resolve([]);
    const season = currentSeason(league);
    return cached(`af:std:${leagueId}:${season}`, TTL.standings, async () => {
      const r = await api("/standings", { league: leagueId, season });
      const groups: any[][] = r.response[0]?.league?.standings ?? [];
      return groups.flatMap((g) =>
        g.map(
          (row: any): StandingRow => ({
            rank: row.rank,
            team: { id: row.team.id, name: row.team.name, logo: row.team.logo },
            points: row.points,
            goalsDiff: row.goalsDiff,
            form: row.form,
            description: row.description,
            group: row.group,
            all: split(row.all),
            home: split(row.home),
            away: split(row.away),
          }),
        ),
      );
    });
  },

  teamSeasonMatches(teamId, leagueId) {
    const league = leagueById(leagueId);
    const season = league ? currentSeason(league) : new Date().getUTCFullYear();
    return cached(`af:teamfx:${teamId}:${season}`, TTL.teamMatches, async () => {
      const r = await api("/fixtures", { team: teamId, season, timezone: TZ });
      return r.response.map(mapFixture).sort((a, b) => a.timestamp - b.timestamp);
    });
  },

  team(teamId) {
    return cached(`af:team:${teamId}`, TTL.team, async () => {
      const r = await api("/teams", { id: teamId });
      const t = r.response[0];
      if (!t) return null;
      const info: TeamInfo = {
        id: t.team.id,
        name: t.team.name,
        logo: t.team.logo,
        country: t.team.country,
        founded: t.team.founded,
        venue: t.venue?.name,
      };
      return info;
    });
  },

  teamLeague(teamId) {
    return cached(`af:teamleague:${teamId}`, TTL.team, async () => {
      const r = await api("/leagues", { team: teamId, current: "true" });
      const ids: number[] = r.response.map((x: any) => x.league.id).filter((id: number) => LEAGUE_IDS.has(id));
      // preferimos la liga doméstica sobre la copa
      return ids.find((id) => !leagueById(id)?.cup) ?? ids[0] ?? null;
    });
  },

  searchTeams(query) {
    const q = query.trim().toLowerCase();
    if (q.length < 3) return Promise.resolve([]);
    return cached(`af:search:${q}`, TTL.search, async () => {
      const r = await api("/teams", { search: q });
      return r.response.slice(0, 20).map(
        (t: any): TeamSearchResult => ({ id: t.team.id, name: t.team.name, logo: t.team.logo, country: t.team.country }),
      );
    });
  },
};
