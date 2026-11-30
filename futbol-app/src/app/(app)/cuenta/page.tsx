import type { Metadata } from "next";
import Link from "next/link";
import { logout } from "@/app/actions/auth";
import { TeamCrest } from "@/components/team-crest";
import { Card, CardHeader, PageHeader } from "@/components/ui";
import { getFavorites } from "@/lib/favorites";
import { isDemo } from "@/lib/football";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = { title: "Mi cuenta" };

export default async function AccountPage() {
  const user = await requireUser();
  const favs = await getFavorites(user.id).catch(() => []);
  return (
    <>
      <PageHeader title="Mi cuenta" />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader title="Perfil" />
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 p-4 text-sm">
            <dt className="text-muted">Nombre</dt><dd className="font-medium">{user.name}</dd>
            <dt className="text-muted">Correo</dt><dd className="truncate">{user.email}</dd>
            <dt className="text-muted">Datos</dt><dd>{isDemo() ? "Modo demostración (simulado)" : "API-Football (en vivo)"}</dd>
          </dl>
          <form action={logout} className="border-t border-line/60 p-4">
            <button className="h-11 w-full rounded-xl border border-loss/40 text-sm font-semibold text-loss hover:bg-loss/10">Cerrar sesión</button>
          </form>
        </Card>
        <Card>
          <CardHeader title="Equipos que sigues" right={<Link href="/analisis" className="text-xs font-medium text-accent">Ver análisis</Link>} />
          {favs.length ? (
            <ul className="divide-y divide-line/50">
              {favs.map((f) => (
                <li key={f.id}>
                  <Link href={`/reportes/${f.teamId}?liga=${f.leagueId}`} className="flex items-center gap-3 px-4 py-2.5 hover:bg-surface-2">
                    <TeamCrest name={f.teamName} logo={f.teamLogo} size={26} />
                    <span className="text-sm font-medium">{f.teamName}</span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="p-4 text-sm text-muted">Toca la estrella en un equipo para seguirlo.</p>
          )}
        </Card>
        <Card className="p-4 text-sm leading-relaxed text-muted lg:col-span-2">
          <p className="mb-1 font-semibold text-text">Juego responsable</p>
          Las probabilidades y “valor” son estimaciones de un modelo estadístico y pueden fallar. Apuesta solo lo que estés dispuesto a perder. En Colombia, si
          sientes que el juego dejó de ser entretenimiento, busca ayuda profesional. Solo mayores de 18 años.
        </Card>
      </div>
    </>
  );
}
