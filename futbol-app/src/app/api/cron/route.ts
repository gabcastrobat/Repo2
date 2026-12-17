import { isoDate, addDays } from "@/lib/dates";
import { predictionsFor } from "@/lib/data";
import { football } from "@/lib/football";
import type { MatchOdds } from "@/lib/football/types";
import { recordPredictions, settlePending } from "@/lib/tracking";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Tarea diaria (vercel.json → crons): cierra los partidos jugados y guarda los pronósticos de hoy y los dos días siguientes.
 * Vercel la llama con `Authorization: Bearer $CRON_SECRET`. También se puede abrir a mano con ese encabezado.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (secret ? req.headers.get("authorization") !== `Bearer ${secret}` : process.env.NODE_ENV === "production") {
    return Response.json({ ok: false, error: secret ? "No autorizado" : "Falta CRON_SECRET en las variables de entorno" }, { status: 401 });
  }
  const out: Record<string, unknown> = {};
  try {
    out.cerrados = await settlePending(80);
  } catch (e) {
    out.errorCierre = e instanceof Error ? e.message : String(e);
  }
  const today = isoDate();
  let saved = 0;
  // hoy y los dos días siguientes: las casas publican cuotas con días de anticipación
  for (const date of [today, addDays(today, 1), addDays(today, 2)]) {
    try {
      const [matches, odds] = await Promise.all([football().matchesByDate(date), football().oddsByDate(date).catch(() => [] as MatchOdds[])]);
      const upcoming = matches.filter((m) => m.status.phase === "upcoming");
      const byId = new Map(odds.map((o) => [o.fixtureId, o]));
      const { predictions } = await predictionsFor(upcoming, odds);
      const items = upcoming.filter((m) => predictions.has(m.id)).map((m) => ({ match: m, analysis: predictions.get(m.id)!, odds: byId.get(m.id) }));
      await recordPredictions(items);
      saved += items.length;
    } catch (e) {
      out[`error_${date}`] = e instanceof Error ? e.message : String(e);
    }
  }
  out.guardados = saved;
  return Response.json({ ok: true, ...out }, { headers: { "cache-control": "no-store" } });
}
