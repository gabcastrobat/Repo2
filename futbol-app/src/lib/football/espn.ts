/* eslint-disable @typescript-eslint/no-explicit-any */
import { isoDate } from "../dates";
import { cached } from "./cache";
import { LEAGUES, currentSeason, domesticLeagues, leagueById, leagueBySlug } from "./leagues";
import { type FootballProvider, ProviderError, type TeamSearchResult, phaseOf } from "./provider";
import { mapOdds } from "./espn-odds";
import type { LeagueInfo, Match, MatchDetail, MatchEvent, MatchOdds, Split, StandingRow, StatRow, TeamInfo } from "./types";

/**
 * Proveedor por defecto: la API pública de ESPN (sin key ni cuota diaria).
 * Da la temporada ACTUAL de todas las ligas seguidas: tablas, calendario, marcadores en vivo,
 * estadísticas, incidencias y cuotas de DraftKings cuando las hay.
 * Los IDs de equipos y partidos son los de ESPN; las ligas se siguen identificando con el ID de leagues.ts.
 */
const SITE = "https://site.api.espn.com/apis/site/v2/sports/soccer";
const STANDINGS = "https://site.api.espn.com/apis/v2/sports/soccer";
const TZ = process.env.APP_TIMEZONE ?? "America/Bogota";
const LIVE_TTL = Number(process.env.LIVE_CACHE_SECONDS ?? 60);

const TTL = {
  live: LIVE_TTL,
  today: 2 * 60,
  day: 15 * 60,
  past: 6 * 60 * 60,
  detailLive: LIVE_TTL,
  detailUpcoming: 10 * 60,
  detail: 6 * 60 * 60,
  standings: 30 * 60,
  yearCurrent: 30 * 60,
  yearPast: 24 * 60 * 60,
  team: 7 * 24 * 60 * 60,
};

async function get(url: string): Promise<any> {
  const res = await fetch(url, { headers: { accept: "application/json" }, cache: "no-store", signal: AbortSignal.timeout(12_000) });
  if (!res.ok) throw new ProviderError(`ESPN respondió ${res.status}`);
  const json: any = await res.json();
  if (json?.code && json?.message) throw new ProviderError(`ESPN: ${json.message}`);
  return json;
}

// ---------- mapeo ----------

const STATUS: Record<string, [string, string]> = {
  STATUS_SCHEDULED: ["NS", "No ha comenzado"],
  STATUS_FIRST_HALF: ["1H", "Primer tiempo"],
  STATUS_HALFTIME: ["HT", "Descanso"],
  STATUS_SECOND_HALF: ["2H", "Segundo tiempo"],
  STATUS_END_OF_REGULATION: ["ET", "Fin del tiempo reglamentario"],
  STATUS_OVERTIME: ["ET", "Tiempo extra"],
  STATUS_FIRST_HALF_EXTRA_TIME: ["ET", "Tiempo extra"],
  STATUS_HALFTIME_EXTRA_TIME: ["BT", "Descanso del tiempo extra"],
  STATUS_SECOND_HALF_EXTRA_TIME: ["ET", "Tiempo extra"],
  STATUS_END_OF_EXTRATIME: ["BT", "Fin del tiempo extra"],
  STATUS_SHOOTOUT: ["P", "Penales"],
  STATUS_IN_PROGRESS: ["LIVE", "En juego"],
  STATUS_DELAYED: ["SUSP", "Retrasado"],
  STATUS_SUSPENDED: ["SUSP", "Suspendido"],
  STATUS_FULL_TIME: ["FT", "Finalizado"],
  STATUS_FINAL: ["FT", "Finalizado"],
  STATUS_FINAL_AET: ["AET", "Finalizado tras prórroga"],
  STATUS_FINAL_PEN: ["PEN", "Finalizado en penales"],
  STATUS_POSTPONED: ["PST", "Aplazado"],
  STATUS_CANCELED: ["CANC", "Cancelado"],
  STATUS_ABANDONED: ["ABD", "Abandonado"],
  STATUS_FORFEIT: ["AWD", "Decisión administrativa"],
};

function mapStatus(st: any): Match["status"] {
  const t = st?.type ?? {};
  let [short, long] = STATUS[t.name] ?? [t.state === "in" ? "LIVE" : t.state === "post" ? "FT" : "NS", t.description ?? ""];
  if (short === "FT" && t.state === "pre") [short, long] = ["NS", "No ha comenzado"];
  const phase = phaseOf(short);
  let elapsed: number | null = null;
  if (phase === "live" || phase === "finished") {
    const m = String(st?.displayClock ?? "").match(/^(\d+)/);
    elapsed = m ? Number(m[1]) : short === "HT" ? 45 : null;
  }
  return { short, long, phase, elapsed };
}

const logoOf = (team: any): string | null => team?.logo ?? team?.logos?.[0]?.href ?? null;
const num = (v: any): number | null => {
  const n = typeof v === "number" ? v : Number.parseFloat(v?.value ?? v?.displayValue ?? v);
  return Number.isFinite(n) ? n : null;
};

function roundLabel(raw: unknown, leagueName?: string): string | null {
  if (!raw) return null;
  const r = String(raw).replace(/^.*?,\s*/, "").trim();
  const same = (x: string) => x.toLowerCase().replace(/[^a-z]/g, "");
  return r && (!leagueName || !same(leagueName).includes(same(r))) ? r : null;
}

/** Evento de scoreboard (o la cabecera de un summary) → Match. */
function mapEvent(e: any, league: LeagueInfo | undefined, leagueName?: string): Match | null {
  const c = e.competitions?.[0] ?? e;
  const home = c.competitors?.find((x: any) => x.homeAway === "home");
  const away = c.competitors?.find((x: any) => x.homeAway === "away");
  if (!home || !away) return null;
  const status = mapStatus(c.status ?? e.status);
  const started = status.phase === "live" || status.phase === "finished";
  const score = (x: any) => (started ? (num(x.score) ?? 0) : null);
  const half = (x: any) => num(x.linescores?.[0]);
  // Con prórroga, ESPN da los goles por periodo: los dos primeros son los 90'.
  const reg = (x: any) => (x.linescores?.length >= 2 ? (num(x.linescores[0]) ?? 0) + (num(x.linescores[1]) ?? 0) : null);
  const extra = status.short === "AET" || status.short === "PEN" || status.short === "ET" || status.short === "BT" || status.short === "P";
  const rh = extra ? reg(home) : null, ra = extra ? reg(away) : null;
  const date = c.date ?? e.date;
  const round = c.altGameNote ?? c.notes?.[0]?.headline ?? null;
  return {
    id: Number(e.id),
    date: new Date(date).toISOString(),
    timestamp: Math.floor(Date.parse(date) / 1000),
    status,
    league: {
      id: league?.id ?? 0,
      name: league?.name ?? leagueName ?? "",
      country: league?.country ?? "",
      logo: null,
      round: roundLabel(round, league?.name ?? leagueName),
      season: e.season?.year ?? (league ? currentSeason(league) : new Date().getUTCFullYear()),
    },
    home: { id: Number(home.team.id), name: home.team.displayName ?? home.team.name, logo: logoOf(home.team) },
    away: { id: Number(away.team.id), name: away.team.displayName ?? away.team.name, logo: logoOf(away.team) },
    goals: { home: score(home), away: score(away) },
    halftime: started && half(home) !== null && half(away) !== null ? { home: half(home), away: half(away) } : undefined,
    regular: rh !== null && ra !== null ? { home: rh, away: ra } : null,
    venue: c.venue?.fullName ?? null,
    referee: null,
  };
}

// Estadísticas de ESPN → nombres que ya usa la app (los de API-Football).
const STAT_MAP: Record<string, string> = {
  possessionPct: "Ball Possession",
  totalShots: "Total Shots",
  shotsOnTarget: "Shots on Goal",
  blockedShots: "Blocked Shots",
  wonCorners: "Corner Kicks",
  foulsCommitted: "Fouls",
  offsides: "Offsides",
  yellowCards: "Yellow Cards",
  redCards: "Red Cards",
  saves: "Goalkeeper Saves",
  totalPasses: "Total passes",
  accuratePasses: "Passes accurate",
};

function mapStats(box: any, homeId: number): StatRow[] {
  const teams: any[] = box?.teams ?? [];
  const h = teams.find((t) => Number(t.team?.id) === homeId);
  const a = teams.find((t) => Number(t.team?.id) !== homeId);
  if (!h || !a) return [];
  const val = (t: any, name: string) => num(t.statistics?.find((s: any) => s.name === name)?.displayValue);
  const out: StatRow[] = [];
  for (const [k, type] of Object.entries(STAT_MAP)) {
    const hv = val(h, k), av = val(a, k);
    if (hv === null && av === null) continue;
    out.push({ type, home: hv, away: av, percent: k === "possessionPct" });
  }
  const off = (t: any) => {
    const tot = val(t, "totalShots"), on = val(t, "shotsOnTarget"), bl = val(t, "blockedShots");
    return tot === null || on === null ? null : Math.max(0, tot - on - (bl ?? 0));
  };
  if (off(h) !== null) out.push({ type: "Shots off Goal", home: off(h), away: off(a) });
  const pass = (t: any) => {
    const tot = val(t, "totalPasses"), acc = val(t, "accuratePasses");
    return tot && acc !== null ? Math.round((acc / tot) * 100) : null;
  };
  if (pass(h) !== null) out.push({ type: "Passes %", home: pass(h), away: pass(a), percent: true });
  // Sin estadísticas reales todavía (todo en cero antes del inicio)
  return out.some((s) => (s.home ?? 0) + (s.away ?? 0) > 0) ? out : [];
}

function minuteOf(clock: any): { minute: number; extra: number | null } {
  const m = String(clock?.displayValue ?? "").match(/^(\d+)'?(?:\+(\d+))?/);
  if (m) return { minute: Number(m[1]), extra: m[2] ? Number(m[2]) : null };
  return { minute: Math.round((clock?.value ?? 0) / 60), extra: null };
}

function mapKeyEvents(list: any[] | undefined, homeId: number): MatchEvent[] {
  const out: MatchEvent[] = [];
  for (const k of list ?? []) {
    const text: string = k.type?.text ?? "";
    const team = Number(k.team?.id);
    if (!team || k.shootout) continue;
    const side = team === homeId ? "home" : "away";
    const { minute, extra } = minuteOf(k.clock);
    const people = (k.participants ?? []).map((p: any) => p.athlete?.displayName).filter(Boolean);
    if (k.scoringPlay) {
      const detail = /own goal/i.test(text) ? "Own Goal" : /penalty/i.test(text) ? "Penalty" : "Normal Goal";
      out.push({ minute, extra, side, type: "Goal", detail, player: people[0] ?? null, assist: detail === "Normal Goal" ? (people[1] ?? null) : null });
    } else if (/red card/i.test(text) || /yellow card/i.test(text)) {
      out.push({ minute, extra, side, type: "Card", detail: /red/i.test(text) ? "Red Card" : "Yellow Card", player: people[0] ?? null });
    } else if (/var/i.test(text)) {
      out.push({ minute, extra, side, type: "Var", detail: text, player: people[0] ?? null });
    }
  }
  return out;
}

const compact = (date: string) => date.replaceAll("-", "");

/** map asíncrono con un máximo de llamadas simultáneas (no saturar a ESPN). */
async function mapLimit<T, R>(items: T[], limit: number, fn: (x: T) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let i = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (i < items.length) {
        const k = i++;
        out[k] = await fn(items[k]);
      }
    }),
  );
  return out;
}

// ---------- consultas con caché ----------

type DayBoard = { matches: Match[]; odds: MatchOdds[] };

/** Partidos de una liga en un día de ESPN (YYYY-MM-DD), con sus cuotas. */
function leagueDay(league: LeagueInfo, date: string): Promise<DayBoard> {
  const today = isoDate();
  const ttl = date === today ? TTL.today : date < today ? TTL.past : TTL.day;
  return cached(`espn:day:${league.espn}:${date}`, ttl, async () => {
    const d = await get(`${SITE}/${league.espn}/scoreboard?dates=${compact(date)}&limit=200`);
    return boardOf(d, league);
  });
}

function boardOf(d: any, league: LeagueInfo): DayBoard {
  const matches: Match[] = [];
  const odds: MatchOdds[] = [];
  for (const e of d.events ?? []) {
    const m = mapEvent(e, league);
    if (!m) continue;
    matches.push(m);
    const o = m.status.phase === "upcoming" ? mapOdds(m.id, e.competitions?.[0]?.odds, "pre") : m.status.phase === "live" ? mapOdds(m.id, e.competitions?.[0]?.odds, "live") : null;
    if (o) odds.push(o);
  }
  return { matches, odds };
}

/** Todos los partidos de una liga en un año calendario (ESPN los da en una sola llamada). */
function leagueYear(league: LeagueInfo, year: number): Promise<Match[]> {
  const current = year >= new Date().getUTCFullYear();
  return cached(`espn:year:${league.espn}:${year}`, current ? TTL.yearCurrent : TTL.yearPast, async () => {
    const d = await get(`${SITE}/${league.espn}/scoreboard?dates=${year}&limit=1000`);
    return (d.events ?? []).map((e: any) => mapEvent(e, league)).filter(Boolean) as Match[];
  });
}

/** Partidos de la temporada vigente de la liga (terminados y por jugar). */
async function seasonMatches(league: LeagueInfo): Promise<Match[]> {
  const season = currentSeason(league);
  const thisYear = new Date().getUTCFullYear();
  const years = league.calendar === "split" ? [season, season + 1].filter((y) => y <= thisYear) : [season];
  const lists = await Promise.all(years.map((y) => leagueYear(league, y).catch(() => [] as Match[])));
  const seen = new Set<number>();
  return lists
    .flat()
    .filter((m) => m.league.season === season && !seen.has(m.id) && seen.add(m.id))
    .sort((a, b) => a.timestamp - b.timestamp);
}

/** Terminados en los últimos 12 meses (incluye la temporada anterior, con menos peso en el modelo). */
async function recentResults(league: LeagueInfo): Promise<Match[]> {
  const y = new Date().getUTCFullYear();
  const lists = await Promise.all([y - 1, y].map((yr) => leagueYear(league, yr).catch(() => [] as Match[])));
  const since = Date.now() / 1000 - 365 * 86400;
  const seen = new Set<number>();
  return lists
    .flat()
    .filter((m) => m.status.phase === "finished" && m.timestamp >= since && !seen.has(m.id) && seen.add(m.id))
    .sort((a, b) => a.timestamp - b.timestamp);
}

const emptySplit = (): Split => ({ played: 0, win: 0, draw: 0, lose: 0, gf: 0, ga: 0 });

function addResult(s: Split, gf: number, ga: number) {
  s.played++;
  s.gf += gf;
  s.ga += ga;
  if (gf > ga) s.win++;
  else if (gf === ga) s.draw++;
  else s.lose++;
}

function standings(leagueId: number): Promise<StandingRow[]> {
  const league = leagueById(leagueId);
  if (!league) return Promise.resolve([]);
  return cached(`espn:std:${league.espn}`, TTL.standings, async () => {
    const [d, season] = await Promise.all([get(`${STANDINGS}/${league.espn}/standings`), seasonMatches(league).catch(() => [] as Match[])]);
    // local/visitante y forma salen de los resultados de la temporada
    const home = new Map<number, Split>();
    const away = new Map<number, Split>();
    const form = new Map<number, string[]>();
    for (const m of season) {
      if (m.status.phase !== "finished") continue;
      const gh = m.goals.home ?? 0, ga = m.goals.away ?? 0;
      for (const [id, gf, gc, map] of [[m.home.id, gh, ga, home], [m.away.id, ga, gh, away]] as const) {
        if (!map.has(id)) map.set(id, emptySplit());
        addResult(map.get(id)!, gf, gc);
        if (!form.has(id)) form.set(id, []);
        form.get(id)!.push(gf > gc ? "W" : gf === gc ? "D" : "L");
      }
    }
    const groups: any[] = d.children ?? [];
    return groups.flatMap((g) =>
      (g.standings?.entries ?? []).map((e: any): StandingRow => {
        const st = (name: string) => num(e.stats?.find((s: any) => s.name === name)) ?? 0;
        const id = Number(e.team.id);
        const all: Split = { played: st("gamesPlayed"), win: st("wins"), draw: st("ties"), lose: st("losses"), gf: st("pointsFor"), ga: st("pointsAgainst") };
        return {
          rank: st("rank") || 0,
          team: { id, name: e.team.displayName ?? e.team.name, logo: logoOf(e.team) },
          points: st("points"),
          goalsDiff: st("pointDifferential") || all.gf - all.ga,
          form: (form.get(id) ?? []).slice(-5).join("") || null,
          description: e.note?.description ?? null,
          group: groups.length > 1 ? g.name : null,
          all,
          home: home.get(id) ?? emptySplit(),
          away: away.get(id) ?? emptySplit(),
        };
      }),
    );
  });
}

/** Liga doméstica del equipo según ESPN (o buscando en las tablas). */
async function teamProfile(teamId: number) {
  return cached(`espn:team:${teamId}`, TTL.team, async () => {
    const d = await get(`${SITE}/all/teams/${teamId}`);
    const t = d.team;
    if (!t) return null;
    const slug = String(t.defaultLeague?.midsizeName ?? t.defaultLeague?.slug ?? "").toLowerCase();
    return {
      info: { id: Number(t.id), name: t.displayName ?? t.name, logo: logoOf(t), country: t.location ?? null, venue: t.venue?.fullName ?? null } as TeamInfo,
      leagueId: leagueBySlug(slug)?.id ?? null,
    };
  });
}

const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

export const espn: FootballProvider = {
  kind: "espn",

  liveMatches() {
    return cached("espn:live", TTL.live, async () => {
      const boards = await Promise.all(
        LEAGUES.map((l) =>
          get(`${SITE}/${l.espn}/scoreboard`)
            .then((d) => boardOf(d, l).matches)
            .catch(() => [] as Match[]),
        ),
      );
      return boards.flat().filter((m) => m.status.phase === "live");
    });
  },

  async matchesByDate(date) {
    const boards = await Promise.all(LEAGUES.map((l) => leagueDay(l, date).catch(() => ({ matches: [], odds: [] }) as DayBoard)));
    const seen = new Set<number>();
    return boards
      .flatMap((b) => b.matches)
      .filter((m) => isoDate(new Date(m.date), TZ) === date && !seen.has(m.id) && seen.add(m.id))
      .sort((a, b) => a.timestamp - b.timestamp);
  },

  async matchDetail(id) {
    const load = async (): Promise<(MatchDetail & { odds: MatchOdds | null }) | null> => {
      const d = await get(`${SITE}/all/summary?event=${id}`);
      const h = d.header;
      if (!h?.competitions?.[0]) return null;
      const league = leagueBySlug(h.league?.slug);
      const match = mapEvent({ ...h, season: h.season }, league, h.league?.name);
      if (!match) return null;
      match.venue = d.gameInfo?.venue?.fullName ?? match.venue;
      match.referee = d.gameInfo?.officials?.[0]?.displayName ?? null;
      // `odds` trae todas las casas (DraftKings + Bet365); `pickcenter` solo la principal.
      const raw = d.odds?.length ? d.odds : d.pickcenter;
      const phase = match.status.phase;
      const odds = phase === "upcoming" ? mapOdds(match.id, raw, "pre") : phase === "live" ? mapOdds(match.id, raw, "live") : null;
      const closingOdds = phase === "live" || phase === "finished" ? mapOdds(match.id, raw, "closing") : null;
      return { match, stats: mapStats(d.boxscore, match.home.id), events: mapKeyEvents(d.keyEvents, match.home.id), odds, closingOdds };
    };
    // Vence según el estado: en vivo rápido; por jugar unos minutos (las cuotas se mueven); terminado, horas.
    return cached(`espn:fx2:${id}`, (d) => (!d ? TTL.detailLive : d.match.status.phase === "finished" ? TTL.detail : d.match.status.phase === "live" ? TTL.detailLive : TTL.detailUpcoming), load);
  },

  async matchOdds(match) {
    const d = await espn.matchDetail(match.id);
    return (d as (MatchDetail & { odds?: MatchOdds | null }) | null)?.odds ?? null;
  },

  async oddsByDate(date) {
    const boards = await Promise.all(LEAGUES.map((l) => leagueDay(l, date).catch(() => ({ matches: [], odds: [] }) as DayBoard)));
    const base = boards.flatMap((b) => b.odds);
    // El scoreboard solo trae DraftKings: para los partidos por jugar se completa con el summary (DraftKings + Bet365).
    const upcoming = new Set(boards.flatMap((b) => b.matches).filter((m) => m.status.phase === "upcoming").map((m) => m.id));
    return mapLimit(base, 6, async (o) => {
      if (!upcoming.has(o.fixtureId)) return o;
      const d = (await espn.matchDetail(o.fixtureId).catch(() => null)) as (MatchDetail & { odds?: MatchOdds | null }) | null;
      return d?.odds && d.odds.bookmakers.length >= o.bookmakers.length ? d.odds : o;
    });
  },

  standings,

  async teamSeasonMatches(teamId, leagueId) {
    const league = leagueById(leagueId);
    if (!league) return [];
    const all = await seasonMatches(league);
    return all.filter((m) => m.home.id === teamId || m.away.id === teamId);
  },

  async leagueResults(leagueId) {
    const league = leagueById(leagueId);
    return league ? recentResults(league) : [];
  },

  async team(teamId) {
    return (await teamProfile(teamId))?.info ?? null;
  },

  async teamLeague(teamId) {
    const p = await teamProfile(teamId).catch(() => null);
    if (p?.leagueId) return p.leagueId;
    for (const l of domesticLeagues()) {
      const rows = await standings(l.id).catch(() => []);
      if (rows.some((r) => r.team.id === teamId)) return l.id;
    }
    return null;
  },

  async searchTeams(query) {
    const q = norm(query.trim());
    if (q.length < 3) return [];
    const tables = await Promise.all(domesticLeagues().map(async (l) => [l, await standings(l.id).catch(() => [])] as const));
    const out: TeamSearchResult[] = [];
    const seen = new Set<number>();
    for (const [l, rows] of tables) {
      for (const r of rows) {
        if (seen.has(r.team.id) || !norm(r.team.name).includes(q)) continue;
        seen.add(r.team.id);
        out.push({ ...r.team, country: l.country, leagueId: l.id });
      }
    }
    return out.slice(0, 20);
  },
};
