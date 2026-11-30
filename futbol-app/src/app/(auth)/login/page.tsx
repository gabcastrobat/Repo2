import type { Metadata } from "next";
import { AuthForm } from "../auth-form";

export const metadata: Metadata = { title: "Iniciar sesión" };

export default function LoginPage() {
  return (
    <>
      <h1 className="mb-1 font-display text-2xl font-bold uppercase">Bienvenido de vuelta</h1>
      <p className="mb-6 text-sm text-muted">Entra para ver tus equipos y análisis.</p>
      <AuthForm mode="login" />
    </>
  );
}
