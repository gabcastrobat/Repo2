import Link from "next/link";
import { MobileTabs, SideNav } from "@/components/app-nav";
import { Brand } from "@/components/brand";
import { IconUser } from "@/components/icons";
import { football, isDemo } from "@/lib/football";
import { requireUser } from "@/lib/session";

function Avatar({ name }: { name: string }) {
  const ini = name.trim().split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase() || "?";
  return <span className="inline-flex size-9 items-center justify-center rounded-full bg-surface-3 text-sm font-semibold">{ini}</span>;
}

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const liveCount = (await football().liveMatches().catch(() => [])).length;
  const demo = isDemo();

  return (
    <div className="lg:flex">
      <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col border-r border-line/60 bg-bg px-4 py-6 lg:flex">
        <Link href="/en-vivo" className="mb-8 px-2"><Brand /></Link>
        <SideNav liveCount={liveCount} />
        <div className="mt-auto">
          <Link href="/cuenta" className="flex items-center gap-3 rounded-xl px-2 py-2 hover:bg-surface">
            <Avatar name={user.name} />
            <span className="min-w-0">
              <span className="block truncate text-sm font-medium">{user.name}</span>
              <span className="block truncate text-xs text-faint">{user.email}</span>
            </span>
          </Link>
        </div>
      </aside>

      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-30 border-b border-line/60 bg-bg/85 pt-[env(safe-area-inset-top)] backdrop-blur-lg lg:hidden">
          <div className="flex h-14 items-center justify-between px-4">
            <Link href="/en-vivo"><Brand /></Link>
            <Link href="/cuenta" aria-label="Mi cuenta" className="text-muted"><span className="sr-only">Cuenta</span><IconUser className="size-6" /></Link>
          </div>
          <MobileTabs liveCount={liveCount} />
        </header>

        {demo && (
          <div className="border-b border-away/30 bg-away/10 px-4 py-2 text-center text-xs text-away lg:text-sm">
            Modo demostración: datos simulados. Configura <code className="font-mono">API_FOOTBALL_KEY</code> para ver partidos reales.
          </div>
        )}

        <main className="mx-auto w-full max-w-5xl px-4 pt-5 pb-[calc(env(safe-area-inset-bottom)+32px)] lg:px-8 lg:pt-8">{children}</main>

        <footer className="mx-auto max-w-5xl px-4 pb-8 text-xs leading-relaxed text-faint lg:px-8">
          Tribuna muestra estimaciones estadísticas, no consejos de apuesta. Las cuotas provienen del proveedor de datos y pueden diferir de las de tu casa de apuestas.
          Juega con responsabilidad · +18.
        </footer>
      </div>
    </div>
  );
}
