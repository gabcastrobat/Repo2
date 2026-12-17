import { SOURCE_LABEL, dataSource } from "@/lib/football";
import { sql } from "drizzle-orm";
import { getDb } from "@/db";
import { configProblems, databaseUrl, rootMessage } from "@/lib/config";

export const dynamic = "force-dynamic";

/**
 * Chequeo de salud del despliegue: abre /api/salud en el navegador.
 * Solo dice SI cada cosa está configurada; nunca muestra valores.
 */
export async function GET() {
  let dbConecta = false;
  let dbError: string | undefined;
  try {
    const db = await getDb();
    await db.execute(sql`select 1`);
    dbConecta = true;
  } catch (e) {
    dbError = rootMessage(e).slice(0, 200);
  }
  const problemas = configProblems();
  if (!dbConecta && dbError && !problemas.length) problemas.push(`La base de datos no responde: ${dbError}`);

  return Response.json(
    {
      ok: problemas.length === 0,
      baseDeDatos: { configurada: !!databaseUrl() || !process.env.VERCEL, conecta: dbConecta },
      authSecret: !!process.env.AUTH_SECRET,
      datosDeFutbol: SOURCE_LABEL[dataSource()],
      problemas,
    },
    { status: problemas.length ? 503 : 200, headers: { "cache-control": "no-store" } },
  );
}
