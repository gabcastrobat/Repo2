import { index, integer, jsonb, pgTable, serial, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Equipos que cada usuario sigue (alimenta la pestaña Análisis). */
export const favorites = pgTable(
  "favorites",
  {
    id: serial("id").primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    teamId: integer("team_id").notNull(),
    teamName: text("team_name").notNull(),
    teamLogo: text("team_logo"),
    leagueId: integer("league_id").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("favorites_user_team").on(t.userId, t.teamId)],
);

/** Caché de respuestas de la API de fútbol: el plan gratis tiene pocas peticiones al día. */
export const apiCache = pgTable("api_cache", {
  key: text("key").primaryKey(),
  data: jsonb("data").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
});

/**
 * Seguimiento del modelo: una fila por partido con lo que se pronosticó ANTES de empezar,
 * las selecciones señaladas (con la cuota del momento) y, al terminar, el resultado y la cuota de cierre.
 * Alimenta la pestaña Rendimiento (acierto, ROI y CLV).
 */
export const predictions = pgTable(
  "predictions",
  {
    fixtureId: integer("fixture_id").primaryKey(),
    leagueId: integer("league_id").notNull(),
    kickoff: timestamp("kickoff", { withTimezone: true }).notNull(),
    home: text("home").notNull(),
    away: text("away").notNull(),
    /** { model, final, market } con 1X2, over 2.5, ambos marcan y goles esperados */
    probs: jsonb("probs").notNull(),
    /** selecciones señaladas: [{ key, label, signal, odd, bookmaker, prob, modelProb, edge, priceEdge, stake, at }] */
    picks: jsonb("picks").notNull(),
    firstSeenAt: timestamp("first_seen_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    resultHome: integer("result_home"),
    resultAway: integer("result_away"),
    /** "ok" | "void" (aplazado/cancelado) */
    status: text("status"),
    /** cierre: { market (1X2 sin margen), odds: { [key]: cuota de cierre }, fair: { [key]: prob. de cierre sin margen } } */
    closing: jsonb("closing"),
    settledAt: timestamp("settled_at", { withTimezone: true }),
  },
  (t) => [index("predictions_pending").on(t.settledAt, t.kickoff)],
);

/** Intentos fallidos de login por correo (frena que alguien pruebe contraseñas a la fuerza). */
export const loginAttempts = pgTable("login_attempts", {
  key: text("key").primaryKey(),
  count: integer("count").notNull(),
  resetAt: timestamp("reset_at", { withTimezone: true }).notNull(),
});

export type User = typeof users.$inferSelect;
export type PredictionRow = typeof predictions.$inferSelect;
export type Favorite = typeof favorites.$inferSelect;
