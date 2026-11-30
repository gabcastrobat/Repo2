import type { Metadata } from "next";
import { AuthForm } from "../auth-form";

export const metadata: Metadata = { title: "Crear cuenta" };

export default function RegisterPage() {
  return (
    <>
      <h1 className="mb-1 font-display text-2xl font-bold uppercase">Crea tu cuenta</h1>
      <p className="mb-6 text-sm text-muted">Sigue equipos y recibe su análisis en un solo lugar.</p>
      <AuthForm mode="register" />
    </>
  );
}
