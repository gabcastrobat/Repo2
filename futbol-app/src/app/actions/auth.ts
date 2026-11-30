"use server";

import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getDb, schema } from "@/db";
import { DB_UNREACHABLE, isConfigError, rootMessage } from "@/lib/config";
import { createSession, destroySession } from "@/lib/session";

export interface AuthState {
  error?: string;
  fieldErrors?: Partial<Record<"name" | "email" | "password", string>>;
  values?: { name?: string; email?: string };
}

const registerSchema = z.object({
  name: z.string().trim().min(2, "Escribe al menos 2 caracteres").max(60),
  email: z.email("Correo no válido").trim().toLowerCase(),
  password: z
    .string()
    .min(8, "Mínimo 8 caracteres")
    .regex(/[A-Za-z]/, "Incluye al menos una letra")
    .regex(/[0-9]/, "Incluye al menos un número"),
});

const loginSchema = z.object({
  email: z.email("Correo no válido").trim().toLowerCase(),
  password: z.string().min(1, "Escribe tu contraseña"),
});

function fieldErrors(error: z.ZodError): AuthState["fieldErrors"] {
  const out: AuthState["fieldErrors"] = {};
  for (const issue of error.issues) {
    const k = issue.path[0] as "name" | "email" | "password";
    if (!out[k]) out[k] = issue.message;
  }
  return out;
}

/** Convierte fallos del servidor en un mensaje útil (y los deja en los logs de Vercel). */
function serverError(action: string, e: unknown): string {
  if (isConfigError(e)) return e.message;
  console.error(`[auth:${action}]`, e);
  const msg = `${e instanceof Error ? e.message : String(e)} ${rootMessage(e)}`;
  if (/Failed query|password authentication|ENOTFOUND|ECONNREFUSED|fetch failed|connect|endpoint|database/i.test(msg)) return DB_UNREACHABLE;
  return "No pudimos completar la operación. Intenta de nuevo en unos segundos.";
}

export async function register(_prev: AuthState, form: FormData): Promise<AuthState> {
  const raw = { name: form.get("name"), email: form.get("email"), password: form.get("password") };
  const values = { name: String(raw.name ?? ""), email: String(raw.email ?? "") };
  const parsed = registerSchema.safeParse(raw);
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error), values };

  try {
    const db = await getDb();
    const existing = await db.select({ id: schema.users.id }).from(schema.users).where(eq(schema.users.email, parsed.data.email));
    if (existing.length) return { fieldErrors: { email: "Ya existe una cuenta con este correo" }, values };

    const passwordHash = await bcrypt.hash(parsed.data.password, 10);
    const [user] = await db
      .insert(schema.users)
      .values({ name: parsed.data.name, email: parsed.data.email, passwordHash })
      .returning({ id: schema.users.id, name: schema.users.name, email: schema.users.email });

    await createSession(user);
  } catch (e) {
    return { error: serverError("register", e), values };
  }
  redirect("/en-vivo"); // fuera del try: redirect() funciona lanzando una excepción
}

export async function login(_prev: AuthState, form: FormData): Promise<AuthState> {
  const raw = { email: form.get("email"), password: form.get("password") };
  const values = { email: String(raw.email ?? "") };
  const parsed = loginSchema.safeParse(raw);
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error), values };

  try {
    const db = await getDb();
    const [user] = await db.select().from(schema.users).where(eq(schema.users.email, parsed.data.email));
    // Mismo mensaje para correo inexistente y contraseña incorrecta (no revela qué cuentas existen).
    const ok = user ? await bcrypt.compare(parsed.data.password, user.passwordHash) : false;
    if (!user || !ok) return { error: "Correo o contraseña incorrectos", values };

    await createSession({ id: user.id, name: user.name, email: user.email });
  } catch (e) {
    return { error: serverError("login", e), values };
  }
  redirect("/en-vivo");
}

export async function logout() {
  await destroySession();
  redirect("/login");
}
