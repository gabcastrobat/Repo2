import { and, inArray, isNull, lt, sql } from "drizzle-orm";
import { getDb, schema } from "@/db";
import type { MatchPrediction } from "./analysis";
import { football } from "./football";
import type { Match, MatchDetail, MatchOdds } from "./football/types";
import { type SelectionKey, bestOdds, consensusProbability, marketView, rankPicks, signalOf } from "./markets";
import type { Closing, StoredPick, StoredProbs, TrackedRow } from "./performance";
import type { Prediction } from "./predict";

/**
 * Seguimiento del modelo.
 *  - record(): guarda el pronóstico pre-partido y las selecciones señaladas (con la cuota de ESE momento).
 *    Se llama al ver Predicciones, Cuotas o un partido, y desde el cron diario.
 *  - settlePending(): al terminar el partido guarda el marcador a los 90' y la cuota de cierre (para el CLV).
 */

const probsOf = (p: Prediction): StoredProbs => ({
  home: p.home,
  draw: p.draw,
  away: p.away,
  over25: p.over["2.5"],
  btts: p.btts,
  lh: p.lambdaHome,
  la: p.lambdaAway,
});

export interface TrackInput {
  match: Match;
  analysis: MatchPrediction;
  odds?: MatchOdds | null;
}

export async function recordPredictions(items: TrackInput[]) {
  const now = Date.now();
  // solo pre-partido y con al menos 5 minutos de margen (después ya no se podría apostar a esa cuota)
  const list = items.filter((x) => x.match.status.phase === "upcoming" && x.match.timestamp * 1000 > now + 5 * 60_000 && !x.analysis.prediction.live);
  if (!list.length) return;
  const db = await getDb();
  const ids = list.map((x) => x.match.id);
  const existing = await db.select({ fixtureId: schema.predictions.fixtureId, picks: schema.predictions.picks }).from(schema.predictions).where(inArray(schema.predictions.fixtureId, ids));
  const prev = new Map(existing.map((r) => [r.fixtureId, (r.picks as StoredPick[]) ?? []]));
  const at = new Date().toISOString();

  const rows = list.map(({ match, analysis, odds }) => {
    const picks = rankPicks(analysis.prediction, odds, analysis.model, { home: match.home.name, away: match.away.name });
    // Se conserva la PRIMERA cuota con la que se señaló cada selección: es la que habría tomado el usuario.
    const merged = new Map((prev.get(match.id) ?? []).map((p) => [`${p.key}|${p.signal}`, p]));
    for (const pk of picks) {
      const signal = signalOf(pk);
      if (!signal || !pk.odd) continue;
      const id = `${pk.key}|${signal}`;
      if (merged.has(id)) continue;
      merged.set(id, {
        key: pk.key,
        market: pk.market,
        label: pk.label,
        signal,
        odd: pk.odd,
        bookmaker: pk.bookmaker,
        prob: pk.prob,
        modelProb: pk.modelProb,
        edge: pk.edge,
        priceEdge: pk.priceEdge,
        stake: pk.stake,
        at,
      });
    }
    const mv = marketView(odds);
    return {
      fixtureId: match.id,
      leagueId: match.league.id,
      kickoff: new Date(match.timestamp * 1000),
      home: match.home.name,
      away: match.away.name,
      probs: {
        model: probsOf(analysis.model),
        final: probsOf(analysis.prediction),
        market: mv ? { home: mv.home, draw: mv.draw, away: mv.away } : null,
      },
      picks: [...merged.values()],
      updatedAt: new Date(),
    };
  });

  await db
    .insert(schema.predictions)
    .values(rows)
    .onConflictDoUpdate({
      target: schema.predictions.fixtureId,
      set: {
        kickoff: sql`excluded.kickoff`,
        probs: sql`excluded.probs`,
        picks: sql`excluded.picks`,
        updatedAt: sql`excluded.updated_at`,
      },
      // un partido ya cerrado no se toca
      setWhere: isNull(schema.predictions.settledAt),
    });
}

/** No rompe la página si la base de datos falla: el seguimiento es secundario. */
export async function recordQuietly(items: TrackInput[]) {
  try {
    await recordPredictions(items);
  } catch (e) {
    console.error("[tracking:record]", e);
  }
}

/** Marcador a los 90' (los mercados se pagan a 90'): sin la prórroga. */
export function regularScore(d: MatchDetail): { home: number; away: number } | null {
  const m = d.match;
  if (m.goals.home === null || m.goals.away === null) return null;
  if (m.status.short !== "AET" && m.status.short !== "PEN") return { home: m.goals.home, away: m.goals.away };
  if (m.regular) return m.regular;
  // por incidencias: goles hasta el 90' (el descuento del 2º tiempo viene como 90+x)
  const goals = d.events.filter((e) => e.type === "Goal" && e.minute <= 90);
  if (!d.events.length) return null;
  return { home: goals.filter((g) => g.side === "home").length, away: goals.filter((g) => g.side === "away").length };
}

function closingOf(odds: MatchOdds | null | undefined, keys: SelectionKey[]): Closing | null {
  if (!odds) return null;
  const best = bestOdds(odds);
  const mv = marketView({ ...odds, live: false });
  const fair: Closing["fair"] = {};
  const prices: Closing["odds"] = {};
  for (const k of keys) {
    const c = consensusProbability(best, k);
    if (c) fair[k] = c;
    if (best[k]) prices[k] = best[k]!.odd;
  }
  return { market: mv ? { home: mv.home, draw: mv.draw, away: mv.away } : null, fair, odds: prices };
}

const VOID = new Set(["PST", "CANC", "ABD", "AWD"]);

/** Cierra los partidos ya jugados (resultado + cierre). Devuelve cuántos cerró. */
export async function settlePending(limit = 40): Promise<number> {
  const db = await getDb();
  const due = await db
    .select()
    .from(schema.predictions)
    .where(and(isNull(schema.predictions.settledAt), lt(schema.predictions.kickoff, new Date(Date.now() - 2.25 * 3600_000))))
    .orderBy(schema.predictions.kickoff)
    .limit(limit);
  let n = 0;
  for (const row of due) {
    const d = await football().matchDetail(row.fixtureId).catch(() => null);
    const old = Date.now() - new Date(row.kickoff).getTime() > 4 * 86400_000;
    const set: Partial<typeof schema.predictions.$inferInsert> = {};
    if (d && d.match.status.phase === "finished") {
      const score = regularScore(d);
      if (!score) continue;
      const keys = ((row.picks as StoredPick[]) ?? []).map((p) => p.key);
      Object.assign(set, { resultHome: score.home, resultAway: score.away, status: "ok", closing: closingOf(d.closingOdds, ["home", "draw", "away", ...keys]), settledAt: new Date() });
    } else if ((d && VOID.has(d.match.status.short)) || old) {
      Object.assign(set, { status: "void", settledAt: new Date() });
    } else continue;
    await db.update(schema.predictions).set(set).where(sql`${schema.predictions.fixtureId} = ${row.fixtureId}`);
    n++;
  }
  return n;
}

export async function trackedRows(): Promise<TrackedRow[]> {
  const db = await getDb();
  const rows = await db.select().from(schema.predictions).orderBy(schema.predictions.kickoff);
  return rows as unknown as TrackedRow[];
}
