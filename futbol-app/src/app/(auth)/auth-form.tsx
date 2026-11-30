"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { type AuthState, login, register } from "@/app/actions/auth";
import { SubmitButton } from "@/components/client";
import { cx } from "@/components/ui";

function Field({
  name, label, type = "text", autoComplete, error, defaultValue, hint,
}: { name: string; label: string; type?: string; autoComplete?: string; error?: string; defaultValue?: string; hint?: string }) {
  const [show, setShow] = useState(false);
  const isPwd = type === "password";
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm font-medium">{label}</span>
      <span className="relative block">
        <input
          name={name}
          type={isPwd && show ? "text" : type}
          autoComplete={autoComplete}
          defaultValue={defaultValue}
          aria-invalid={!!error}
          aria-describedby={error ? `${name}-err` : undefined}
          required
          className={cx(
            "h-12 w-full rounded-xl border bg-surface-2 px-4 text-[16px] outline-none transition-colors placeholder:text-faint focus:border-accent",
            error ? "border-loss" : "border-line",
            isPwd && "pr-20",
          )}
        />
        {isPwd && (
          <button type="button" onClick={() => setShow((s) => !s)} className="absolute top-1/2 right-3 -translate-y-1/2 rounded-md px-2 py-1 text-xs font-medium text-muted hover:text-text">
            {show ? "Ocultar" : "Mostrar"}
          </button>
        )}
      </span>
      {error ? (
        <span id={`${name}-err`} className="mt-1.5 block text-xs text-loss">{error}</span>
      ) : hint ? (
        <span className="mt-1.5 block text-xs text-faint">{hint}</span>
      ) : null}
    </label>
  );
}

export function AuthForm({ mode }: { mode: "login" | "register" }) {
  const [state, action] = useActionState<AuthState, FormData>(mode === "login" ? login : register, {});
  const fe = state.fieldErrors ?? {};
  return (
    <form action={action} className="space-y-4" noValidate>
      {mode === "register" && <Field name="name" label="Nombre" autoComplete="name" error={fe.name} defaultValue={state.values?.name} />}
      <Field name="email" label="Correo" type="email" autoComplete="email" error={fe.email} defaultValue={state.values?.email} />
      <Field
        name="password"
        label="Contraseña"
        type="password"
        autoComplete={mode === "login" ? "current-password" : "new-password"}
        error={fe.password}
        hint={mode === "register" ? "Mínimo 8 caracteres, con letras y números." : undefined}
      />
      {state.error && <p role="alert" className="rounded-lg bg-loss/10 px-3 py-2 text-sm text-loss">{state.error}</p>}
      <SubmitButton>{mode === "login" ? "Entrar" : "Crear cuenta"}</SubmitButton>
      <p className="text-center text-sm text-muted">
        {mode === "login" ? (
          <>¿No tienes cuenta? <Link href="/registro" className="font-medium text-accent">Regístrate</Link></>
        ) : (
          <>¿Ya tienes cuenta? <Link href="/login" className="font-medium text-accent">Inicia sesión</Link></>
        )}
      </p>
    </form>
  );
}
