import { redirect } from "next/navigation";
import { Brand } from "@/components/brand";
import { getSession } from "@/lib/session";

export default async function AuthLayout({ children }: { children: React.ReactNode }) {
  if (await getSession()) redirect("/en-vivo");
  return (
    <div className="pitch-bg flex min-h-dvh flex-col items-center justify-center px-4 py-10">
      <div className="w-full max-w-[400px]">
        <div className="mb-8 flex flex-col items-center text-center">
          <Brand large />
          <p className="mt-3 max-w-xs text-sm text-muted">Partidos en vivo de Europa y América, cuotas, estadísticas y predicciones con datos.</p>
        </div>
        <div className="rounded-3xl border border-line/70 bg-surface/90 p-6 shadow-2xl shadow-black/40 backdrop-blur">{children}</div>
        <p className="mt-6 text-center text-xs text-faint">Solo mayores de 18. Las predicciones son estimaciones estadísticas, no garantías.</p>
      </div>
    </div>
  );
}
