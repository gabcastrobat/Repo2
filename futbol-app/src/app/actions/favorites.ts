"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { getDb, schema } from "@/db";
import { requireUser } from "@/lib/session";

export async function toggleFavorite(input: { teamId: number; teamName: string; teamLogo?: string | null; leagueId: number }) {
  const user = await requireUser();
  const db = await getDb();
  const where = and(eq(schema.favorites.userId, user.id), eq(schema.favorites.teamId, input.teamId));
  const existing = await db.select({ id: schema.favorites.id }).from(schema.favorites).where(where);

  if (existing.length) {
    await db.delete(schema.favorites).where(where);
  } else {
    await db.insert(schema.favorites).values({
      userId: user.id,
      teamId: input.teamId,
      teamName: input.teamName,
      teamLogo: input.teamLogo ?? null,
      leagueId: input.leagueId,
    });
  }
  revalidatePath("/analisis");
  return { following: !existing.length };
}
