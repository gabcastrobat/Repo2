"use client";

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div role="alert" className="rounded-2xl border border-loss/40 bg-loss/10 p-6 text-center">
      <p className="font-semibold text-loss">Algo salió mal</p>
      <p className="mt-1 text-sm text-muted">{error.message || "Error inesperado"}</p>
      <button onClick={reset} className="mt-4 rounded-full bg-surface-3 px-4 py-2 text-sm font-medium">Reintentar</button>
    </div>
  );
}
