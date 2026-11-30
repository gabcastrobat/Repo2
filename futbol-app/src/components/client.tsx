"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { useFormStatus } from "react-dom";
import { toggleFavorite } from "@/app/actions/favorites";
import { IconStar } from "./icons";
import { cx } from "./ui";

/** Refresca los datos del servidor cada N segundos mientras la pestaña está visible. */
export function AutoRefresh({ seconds = 60 }: { seconds?: number }) {
  const router = useRouter();
  const [left, setLeft] = useState(seconds);

  useEffect(() => {
    const id = setInterval(() => {
      if (document.visibilityState !== "visible") return;
      setLeft((s) => {
        if (s <= 1) {
          router.refresh();
          return seconds;
        }
        return s - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [router, seconds]);

  return (
    <button
      type="button"
      onClick={() => {
        router.refresh();
        setLeft(seconds);
      }}
      className="inline-flex items-center gap-1.5 rounded-full border border-line px-3 py-1.5 text-xs text-muted hover:text-text"
      title="Actualizar ahora"
    >
      <span className="live-dot" />
      Actualiza en {left}s
    </button>
  );
}

export function FollowButton({ team, leagueId, initial, compact }: { team: { id: number; name: string; logo?: string | null }; leagueId: number; initial: boolean; compact?: boolean }) {
  const [following, setFollowing] = useState(initial);
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      aria-pressed={following}
      onClick={() =>
        start(async () => {
          setFollowing((f) => !f); // optimista
          try {
            const r = await toggleFavorite({ teamId: team.id, teamName: team.name, teamLogo: team.logo, leagueId });
            setFollowing(r.following);
          } catch {
            setFollowing((f) => !f);
          }
        })
      }
      className={cx(
        "inline-flex items-center gap-1.5 rounded-full border font-medium transition-colors disabled:opacity-60",
        compact ? "size-9 justify-center" : "h-9 px-3.5 text-sm",
        following ? "border-accent/50 bg-accent/10 text-accent" : "border-line text-muted hover:text-text",
      )}
      title={following ? "Dejar de seguir" : "Seguir equipo"}
    >
      <IconStar filled={following} className="size-4" />
      {!compact && (following ? "Siguiendo" : "Seguir")}
    </button>
  );
}

export function SubmitButton({ children, className }: { children: React.ReactNode; className?: string }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className={cx(
        "inline-flex h-12 w-full items-center justify-center rounded-xl bg-accent font-semibold text-accent-ink transition-opacity hover:opacity-90 disabled:opacity-60",
        className,
      )}
    >
      {pending ? "Un momento…" : children}
    </button>
  );
}
