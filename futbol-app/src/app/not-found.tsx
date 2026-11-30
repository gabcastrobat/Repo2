import Link from "next/link";

export default function NotFound() {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-3 px-6 text-center">
      <p className="font-display text-6xl font-bold text-accent">404</p>
      <p className="text-muted">Esta jugada no existe.</p>
      <Link href="/en-vivo" className="rounded-full bg-surface-3 px-4 py-2 text-sm font-medium">Volver al inicio</Link>
    </div>
  );
}
