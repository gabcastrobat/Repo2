type P = { className?: string };
const base = (className?: string) => ({
  className: className ?? "size-5",
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.8,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true,
});

export const IconLive = ({ className }: P) => (
  <svg {...base(className)}><circle cx="12" cy="12" r="2.5" /><path d="M7.8 7.8a6 6 0 0 0 0 8.4M16.2 7.8a6 6 0 0 1 0 8.4M5 5a10 10 0 0 0 0 14M19 5a10 10 0 0 1 0 14" /></svg>
);
export const IconCalendar = ({ className }: P) => (
  <svg {...base(className)}><rect x="3.5" y="5" width="17" height="15" rx="2.5" /><path d="M3.5 10h17M8 3v4M16 3v4" /></svg>
);
export const IconOdds = ({ className }: P) => (
  <svg {...base(className)}><path d="M4 19V5M4 19h16" /><path d="m7 15 4-4 3 3 5-6" /></svg>
);
export const IconStats = ({ className }: P) => (
  <svg {...base(className)}><path d="M6 20V11M12 20V4M18 20v-6" /></svg>
);
export const IconReport = ({ className }: P) => (
  <svg {...base(className)}><path d="M7 3.5h7l4 4V20a.5.5 0 0 1-.5.5h-10A1.5 1.5 0 0 1 6 19V5a1.5 1.5 0 0 1 1-1.5Z" /><path d="M14 3.5V8h4M9 13h6M9 16.5h4" /></svg>
);
export const IconAnalysis = ({ className }: P) => (
  <svg {...base(className)}><circle cx="11" cy="11" r="6.5" /><path d="m20 20-4.2-4.2M8.5 12.5l1.8-2 1.6 1.4 2-2.4" /></svg>
);
export const IconSpark = ({ className }: P) => (
  <svg {...base(className)}><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1" /><circle cx="12" cy="12" r="2.6" /></svg>
);
export const IconTarget = ({ className }: P) => (
  <svg {...base(className)}><circle cx="12" cy="12" r="8.5" /><circle cx="12" cy="12" r="4.5" /><circle cx="12" cy="12" r="0.8" fill="currentColor" /></svg>
);
export const IconStar = ({ className, filled }: P & { filled?: boolean }) => (
  <svg {...base(className)} fill={filled ? "currentColor" : "none"}><path d="m12 3.6 2.6 5.3 5.8.8-4.2 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.2-4.1 5.8-.8L12 3.6Z" /></svg>
);
export const IconUser = ({ className }: P) => (
  <svg {...base(className)}><circle cx="12" cy="8.5" r="3.8" /><path d="M4.5 20c1.3-3.6 4.2-5.3 7.5-5.3s6.2 1.7 7.5 5.3" /></svg>
);
export const IconChevron = ({ className }: P) => (
  <svg {...base(className)}><path d="m9 6 6 6-6 6" /></svg>
);
export const IconBack = ({ className }: P) => (
  <svg {...base(className)}><path d="m15 6-6 6 6 6" /></svg>
);
export const IconSearch = ({ className }: P) => (
  <svg {...base(className)}><circle cx="11" cy="11" r="6.5" /><path d="m20 20-4.2-4.2" /></svg>
);
export const IconBall = ({ className }: P) => (
  <svg {...base(className)}><circle cx="12" cy="12" r="8.5" /><path d="m12 7.5 3.6 2.6-1.4 4.2H9.8l-1.4-4.2L12 7.5ZM12 3.5v4M15.6 10.1l4.4-1.3M14.2 14.3l2.6 3.7M9.8 14.3 7.2 18M8.4 10.1 4 8.8" /></svg>
);
export const IconCard = ({ className, color }: P & { color: string }) => (
  <svg className={className ?? "size-3.5"} viewBox="0 0 12 16" aria-hidden><rect x="1" y="1" width="10" height="14" rx="1.5" fill={color} /></svg>
);
