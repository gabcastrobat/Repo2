import { cx } from "./ui";

export function Brand({ large }: { large?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2">
      <span className={cx("relative inline-flex items-center justify-center rounded-lg bg-accent text-accent-ink", large ? "size-11" : "size-8")}>
        <svg viewBox="0 0 24 24" className={large ? "size-6" : "size-[18px]"} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden>
          <path d="M4 18V12M9 18V8M14 18v-4M19 18V5" />
        </svg>
      </span>
      <span className={cx("font-display font-bold tracking-tight uppercase", large ? "text-3xl" : "text-xl")}>
        Tribuna
      </span>
    </span>
  );
}
