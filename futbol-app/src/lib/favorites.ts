import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import type { Favorite } from "@/db/schema";

export async function getFavorites(userId: string): Promise<Favorite[]> {
  const db = await getDb();
  return db.select().from(schema.favorites).where(eq(schema.favorites.userId, userId)).orderBy(schema.favorites.createdAt);
}
