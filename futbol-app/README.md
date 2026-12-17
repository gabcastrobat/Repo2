# Tribuna ⚽📊

App de estadísticas de fútbol **en vivo** para Europa y América: partidos, cuotas, estadísticas, reportes por equipo, análisis de tus equipos y predicciones basadas en datos. Pensada primero para celular, funciona igual en PC.

**Stack:** Next.js 16 (React 19 + TypeScript) · Tailwind CSS 4 · Neon (Postgres) con Drizzle ORM · Vercel · ESPN como fuente de datos (temporada actual, sin key). API-Football opcional con plan pago.

## Pestañas

| Pestaña | Qué hace |
|---|---|
| **En vivo** | Partidos jugándose ahora, agrupados por liga, con probabilidad en vivo del modelo. Se actualiza sola. |
| **Partidos** | Programación por día (ayer → +4 días), filtro Europa / América. Cada partido abre su detalle: resumen, estadísticas, cuotas y predicción. |
| **Cuotas** | Mejor cuota del mercado por selección (1X2, Goles 2.5, Ambos marcan, Doble oportunidad), margen de la casa, número de casas y probabilidad del pronóstico. Recuadro lima = posible valor o mejor precio. |
| **Estadísticas** | Tabla por liga, % de victorias local/empate/visitante, goles por partido y líderes (ataque, defensa, local, visitante, forma). |
| **Reportes** | Reporte de cualquier equipo: forma, goles, local vs. visitante, tendencias de apuesta (over 1.5/2.5/3.5, ambos marcan, valla invicta), índices y lectura en texto. |
| **Análisis** | Los equipos que sigues (⭐), con su análisis y un **comparador** cara a cara. |
| **Predicciones** | Probabilidades de cada partido, marcador probable, confianza y selecciones con valor frente a las cuotas. |
| **Rendimiento** | Seguimiento del modelo: cada pronóstico se guarda antes del partido y se cierra con el resultado y la cuota de cierre. Brier y log loss frente al mercado, calibración, ROI y CLV de las señales, por liga. |

## Cómo predice (resumen)

1. **Rating por equipo** con los resultados de los últimos 12 meses de su liga: ataque y defensa **ajustados por el rival** (golear al último vale menos que golear al líder), más peso a lo reciente (vida media de 120 días) y encogidos hacia la media cuando hay pocos partidos. Los recién ascendidos arrancan un poco por debajo de la media.
2. **Nivel de liga** (`level` en `src/lib/football/leagues.ts`) para cruces entre ligas: en Champions o Libertadores cada equipo usa el rating de su liga doméstica y se corrige por la diferencia de nivel (un equipo flojo de la BetPlay no le gana "al 90%" al PSG).
3. Goles esperados = media de la liga × ataque × defensa rival × localía (medida en la propia liga) × nivel × racha (pesa poco).
4. Poisson con corrección Dixon-Coles → 1X2, over/under, ambos marcan, marcadores, hándicap asiático y totales con cualquier línea (con devolución y líneas de cuarto). El ρ de Dixon-Coles se ajusta por liga (hay ligas mucho más empatadoras). Los partidos con prórroga cuentan con el marcador de los 90'.
5. **En vivo** proyecta solo el tiempo restante (en el 2º tiempo se marca más que en el 1º), pondera el dominio (tiros a puerta, xG) y las expulsiones (`RED_CARD` en `predict.ts`). Solo se comparan cuotas en vivo si el mercado sigue abierto: ESPN deja la cuota pre-partido como `close` y marca la actual como `OFF`.
6. **Mercado**: con cuotas pre-partido se combina 60% mercado y 40% estadística (1X2 y la línea de goles principal, sea 2.5, 3 o 4.5).
7. **Señales**: *valor* = pronóstico × cuota − 1 ≥ 5%; *mejor precio* = una casa paga ≥ 2% por encima del consenso sin margen de las demás (no depende del modelo). Se muestra también la ventaja del **modelo solo**, el movimiento de cuota desde la apertura y un stake de ¼ de Kelly (tope 5%).
8. **Contexto informativo** (no cambia las probabilidades hasta medirlo): días de descanso de cada equipo y partidos en altura (`src/lib/context.ts`).

**Medirlo**: la pestaña Rendimiento muestra si el pronóstico le gana al mercado de cierre (Brier) y si las señales tienen CLV positivo. Con eso se ajustan `MARKET_WEIGHT`, los umbrales y `RED_CARD` con datos, no a ojo.

Calibración inicial: contra 69 partidos reales con cuotas de DraftKings (12 ligas, dic-2026) el error medio en 1X2 frente al mercado es ~4 puntos. Las diferencias grandes suelen ser equipos con buena racha pero plantilla modesta (el modelo solo ve resultados, no nombres).

El código está en `src/lib/predict.ts`, `src/lib/analysis.ts` y `src/lib/markets.ts`, con tests en `tests/`.

> Son estimaciones estadísticas, no garantías. +18, juega con responsabilidad.

## Correr en local

```bash
cd futbol-app
npm install
cp .env.example .env.local   # opcional
npm run dev                  # http://localhost:3000
```

- Sin `DATABASE_URL` usa una base Postgres embebida (PGlite) en `./.pglite`: las cuentas funcionan sin configurar nada.
- Por defecto los datos vienen de **ESPN**: temporada actual, en vivo, sin key ni cuota diaria.
- `DATA_SOURCE=demo` arranca en **modo demostración** (temporada simulada, resultados inventados).
- `DATA_SOURCE=api-football` + `API_FOOTBALL_KEY` usa API-Football. Solo vale la pena con un **plan pago**: el gratis solo da temporadas viejas (por eso antes salía Liverpool 1º: era la tabla 2024/25).

```bash
npm test          # tests del modelo
npm run typecheck
npm run build
```

## Desplegar (Neon + Vercel)

1. **Neon**: crea un proyecto en [neon.com](https://neon.com) y copia la *connection string* (la "pooled"). Alternativa: en Vercel instala la integración de Neon desde el Marketplace, que crea la variable `DATABASE_URL` por ti.
2. **Datos**: no hace falta nada, ESPN funciona sin key. (Opcional: API-Football con plan pago.)
3. **Vercel**: *Add New → Project* → importa este repo y en **Root Directory** elige `futbol-app`.
4. Variables de entorno en Vercel:

| Variable | Valor |
|---|---|
| `DATABASE_URL` | connection string de Neon |
| `AUTH_SECRET` | `openssl rand -base64 32` |
| `DATA_SOURCE` | opcional: `espn` (por defecto), `api-football` (plan pago) o `demo` |
| `API_FOOTBALL_KEY` | solo si usas `DATA_SOURCE=api-football` |
| `APP_TIMEZONE` | opcional, por defecto `America/Bogota` |
| `LIVE_CACHE_SECONDS` | opcional, segundos de caché de "en vivo" (por defecto 60 con ESPN, 90 con API-Football) |
| `ODDS_MAX_PAGES` | opcional, páginas de cuotas por día (por defecto 2) |
| `CRON_SECRET` | texto aleatorio (≥ 16 caracteres): protege `/api/cron` |

Las tablas (`users`, `favorites`, `api_cache`, `predictions`, `login_attempts`) se crean solas en la primera petición.

**Cron diario** (`vercel.json`): `/api/cron` cierra los partidos jugados y guarda los pronósticos de hoy y los dos días siguientes. En el plan Hobby de Vercel un cron corre como máximo una vez al día (con una hora de margen); por eso los pronósticos también se guardan al abrir Predicciones, Cuotas o un partido, y los partidos se cierran al abrir Rendimiento. Para probarlo a mano: `curl -H "Authorization: Bearer $CRON_SECRET" https://<tu-app>.vercel.app/api/cron`.

**¿Algo falla?** Abre `https://<tu-app>.vercel.app/api/salud`: dice si la base de datos conecta, si hay `AUTH_SECRET` y qué falta configurar (nunca muestra valores). Las pantallas de login y registro también avisan si falta algo. Si prefieres migraciones: `DATABASE_URL=... npm run db:push`.

## Sobre los datos y Betplay

- **ESPN** (por defecto): tablas, calendario, marcadores en vivo, estadísticas, incidencias y cuotas de DraftKings (1X2, total de goles y hándicap, con apertura y cierre) y Bet365 (1X2, doble oportunidad y línea asiática de goles) cuando las hay. Es una API pública no documentada: si algún día cambia, `DATA_SOURCE=api-football` con plan pago es la alternativa. Todo pasa por la caché en Neon (`api_cache`): en vivo 60 s, día de hoy 2 min, tablas 30 min, temporada 30 min.
- Al pasar de API-Football a ESPN cambian los IDs de equipos. Los favoritos guardados antes se reconectan por nombre en Análisis; si alguno no aparece, vuelve a seguirlo.
- Betplay **no ofrece una API pública**: las cuotas son referencia del mercado; la cuota exacta de Betplay puede variar.
- Algunas ligas muestran la fase actual tal cual la publica la liga (p. ej. cuadrangulares de la BetPlay). El modelo usa igual todos los partidos del año.
- Las ligas seguidas están en `src/lib/football/leagues.ts` (con su código ESPN y su nivel). Agrega o quita ligas ahí.

## Estructura

```
src/
  app/(auth)/          login y registro
  app/(app)/           pestañas (protegidas por sesión)
  app/actions/         server actions: auth y favoritos
  components/          UI: navegación, tarjetas, gráficas, panel de predicción
  db/                  esquema Drizzle + conexión (Neon o PGlite)
  lib/football/        proveedores (ESPN, API-Football, demo), caché, ligas
  lib/predict.ts       ratings ajustados por rival + Poisson/Dixon-Coles
  lib/analysis.ts      carga de ratings por liga/copa y claves del pronóstico
  lib/markets.ts       cuotas, líneas asiáticas, mejor precio, valor, Kelly, movimiento
  lib/football/espn-odds.ts  cuotas de ESPN por momento (pre-partido, en vivo, cierre)
  lib/tracking.ts      guarda pronósticos y los cierra (resultado + cuota de cierre)
  lib/performance.ts   Brier, calibración, ROI y CLV
  lib/context.ts       estadios en altura
  app/api/cron/        tarea diaria de seguimiento
  lib/team-analytics.ts agregados, índices y textos de análisis
```
