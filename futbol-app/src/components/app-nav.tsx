"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { IconAnalysis, IconCalendar, IconLive, IconOdds, IconReport, IconSpark, IconStats, IconTarget } from "./icons";
import { cx } from "./ui";

export const NAV = [
  { href: "/en-vivo", label: "En vivo", Icon: IconLive, match: ["/en-vivo"] },
  { href: "/partidos", label: "Partidos", Icon: IconCalendar, match: ["/partidos", "/partido"] },
  { href: "/cuotas", label: "Cuotas", Icon: IconOdds, match: ["/cuotas"] },
  { href: "/estadisticas", label: "Estadísticas", Icon: IconStats, match: ["/estadisticas"] },
  { href: "/reportes", label: "Reportes", Icon: IconReport, match: ["/reportes"] },
  { href: "/analisis", label: "Análisis", Icon: IconAnalysis, match: ["/analisis"] },
  { href: "/predicciones", label: "Predicciones", Icon: IconSpark, match: ["/predicciones"] },
  { href: "/rendimiento", label: "Rendimiento", Icon: IconTarget, match: ["/rendimiento"] },
];

function useActive() {
  const path = usePathname();
  return (m: string[]) => m.some((p) => path === p || path.startsWith(p + "/"));
}

/** Pestañas horizontales deslizables (celular/tablet). */
export function MobileTabs({ liveCount }: { liveCount?: number }) {
  const isActive = useActive();
  const ref = useRef<HTMLDivElement>(null);
  const path = usePathname();

  useEffect(() => {
    ref.current?.querySelector<HTMLElement>("[aria-current=page]")?.scrollIntoView({ inline: "center", block: "nearest", behavior: "smooth" });
  }, [path]);

  return (
    <nav aria-label="Secciones" className="lg:hidden">
      <div ref={ref} className="no-scrollbar flex gap-1 overflow-x-auto px-3">
        {NAV.map(({ href, label, Icon, match }) => {
          const active = isActive(match);
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? "page" : undefined}
              className={cx(
                "relative flex shrink-0 items-center gap-1.5 px-3 py-3 text-[14px] font-medium whitespace-nowrap transition-colors",
                active ? "text-text" : "text-muted hover:text-text",
              )}
            >
              <Icon className={cx("size-[18px]", active && "text-accent")} />
              {label}
              {href === "/en-vivo" && !!liveCount && (
                <span className="rounded-full bg-live px-1.5 text-[11px] leading-[18px] font-bold text-white">{liveCount}</span>
              )}
              {active && <span className="absolute inset-x-3 bottom-0 h-[3px] rounded-t-full bg-accent" />}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}

/** Barra lateral (PC). */
export function SideNav({ liveCount }: { liveCount?: number }) {
  const isActive = useActive();
  return (
    <nav aria-label="Secciones" className="space-y-1">
      {NAV.map(({ href, label, Icon, match }) => {
        const active = isActive(match);
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={cx(
              "flex items-center gap-3 rounded-xl px-3 py-2.5 text-[15px] font-medium transition-colors",
              active ? "bg-surface-2 text-text" : "text-muted hover:bg-surface hover:text-text",
            )}
          >
            <Icon className={cx("size-5", active && "text-accent")} />
            <span className="flex-1">{label}</span>
            {href === "/en-vivo" && !!liveCount && <span className="rounded-full bg-live px-2 text-xs leading-5 font-bold text-white">{liveCount}</span>}
          </Link>
        );
      })}
    </nav>
  );
}
