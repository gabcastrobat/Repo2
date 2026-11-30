import { redirect } from "next/navigation";
import { Brand } from "@/components/brand";
import { configProblems } from "@/lib/config";
import { getSession } from "@/lib/session";

export default async function AuthLayout({ children }: { children: React.ReactNode }) {
  // Leer la sesión primero (usa cookies) mantiene la página dinámica: el chequeo de
  // configuración se evalúa en cada visita, no una sola vez al compilar.
  const session = await getSession();
  const problems = configProblems();
  if (session && !problems.length) redirect("/en-vivo");
  return (
    <div className="pitch-bg flex min-h-dvh flex-col items-center justify-center px-4 py-10">
      <div className="w-full max-w-[400px]">
        <div className="mb-8 flex flex-col items-center text-center">
          <Brand large />
          <p className="mt-3 max-w-xs text-sm text-muted">Partidos en vivo de Europa y América, cuotas, estadísticas y predicciones con datos.</p>
        </div>
        {problems.length > 0 && (
          <div role="alert" className="mb-4 rounded-2xl border border-away/40 bg-away/10 p-4 text-sm">
            <p className="mb-1 font-semibold text-away">Falta configurar el despliegue</p>
            <ul className="space-y-1.5 text-muted">
              {problems.map((p) => (
                <li key={p}>• {p}</li>
              ))}
            </ul>
          </div>
        )}
        <div className="rounded-3xl border border-line/70 bg-surface/90 p-6 shadow-2xl shadow-black/40 backdrop-blur">{children}</div>
        <p className="mt-6 text-center text-xs text-faint">Solo mayores de 18. Las predicciones son estimaciones estadísticas, no garantías.</p>
      </div>
    </div>
  );
}
