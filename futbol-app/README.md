# Tribuna ⚽📊

App de estadísticas de fútbol **en vivo** para Europa y América: partidos, cuotas, estadísticas, reportes por equipo, análisis de tus equipos y predicciones basadas en datos. Pensada primero para celular, funciona igual en PC.

**Stack:** Next.js 16 (React 19 + TypeScript) · Tailwind CSS 4 · Neon (Postgres) con Drizzle ORM · Vercel · API-Football como fuente de datos.

## Pestañas

| Pestaña | Qué hace |
|---|---|
| **En vivo** | Partidos jugándose ahora, agrupados por liga, con probabilidad en vivo del modelo. Se actualiza sola. |
| **Partidos** | Programación por día (ayer → +4 días), filtro Europa / América. Cada partido abre su detalle: resumen, estadísticas, cuotas y predicción. |
| **Cuotas** | Mejor cuota del mercado por selección (1X2, Goles 2.5, Ambos marcan, Doble oportunidad), margen de la casa y probabilidad del modelo. Recuadro lima = posible valor. |
| **Estadísticas** | Tabla por liga, % de victorias local/empate/visitante, goles por partido y líderes (ataque, defensa, local, visitante, forma). |
| **Reportes** | Reporte de cualquier equipo: forma, goles, local vs. visitante, tendencias de apuesta (over 1.5/2.5/3.5, ambos marcan, valla invicta), índices y lectura en texto. |
| **Análisis** | Los equipos que sigues (⭐), con su análisis y un **comparador** cara a cara. |
| **Predicciones** | Probabilidades de cada partido, marcador probable, confianza y selecciones con valor frente a las cuotas. |

## Cómo predice (resumen)

Modelo Poisson: fuerza de ataque y defensa de cada equipo **como local y como visitante**, relativa al promedio de su liga, con ajuste por muestra pequeña y por racha. De ahí salen los goles esperados y la probabilidad de cada marcador → 1X2, over/under, ambos marcan. En vivo proyecta solo el tiempo restante sobre el marcador actual y pondera dominio (tiros a puerta, xG, expulsiones). **Valor** = probabilidad del modelo × cuota − 1 ≥ 5%.

El código está en `src/lib/predict.ts` y `src/lib/markets.ts`, con tests en `tests/`.

> Son estimaciones estadísticas, no garantías. +18, juega con responsabilidad.

## Correr en local

```bash
cd futbol-app
npm install
cp .env.example .env.local   # opcional
npm run dev                  # http://localhost:3000
```

- Sin `DATABASE_URL` usa una base Postgres embebida (PGlite) en `./.pglite`: las cuentas funcionan sin configurar nada.
- Sin `API_FOOTBALL_KEY` arranca en **modo demostración**: temporada simulada con equipos reales y resultados inventados (los partidos "en vivo" avanzan con el reloj).

```bash
npm test          # tests del modelo
npm run typecheck
npm run build
```

## Desplegar (Neon + Vercel)

1. **Neon**: crea un proyecto en [neon.com](https://neon.com) y copia la *connection string* (la "pooled"). Alternativa: en Vercel instala la integración de Neon desde el Marketplace, que crea la variable `DATABASE_URL` por ti.
2. **API-Football**: crea una cuenta en [dashboard.api-football.com](https://dashboard.api-football.com) y copia tu API key.
3. **Vercel**: *Add New → Project* → importa este repo y en **Root Directory** elige `futbol-app`.
4. Variables de entorno en Vercel:

| Variable | Valor |
|---|---|
| `DATABASE_URL` | connection string de Neon |
| `AUTH_SECRET` | `openssl rand -base64 32` |
| `API_FOOTBALL_KEY` | tu key (sin ella, la app queda en modo demo) |
| `APP_TIMEZONE` | opcional, por defecto `America/Bogota` |
| `LIVE_CACHE_SECONDS` | opcional, segundos de caché de "en vivo" (por defecto 90) |
| `ODDS_MAX_PAGES` | opcional, páginas de cuotas por día (por defecto 2) |

Las tablas (`users`, `favorites`, `api_cache`) se crean solas en la primera petición.

**¿Algo falla?** Abre `https://<tu-app>.vercel.app/api/salud`: dice si la base de datos conecta, si hay `AUTH_SECRET` y qué falta configurar (nunca muestra valores). Las pantallas de login y registro también avisan si falta algo. Si prefieres migraciones: `DATABASE_URL=... npm run db:push`.

## Sobre los datos y Betplay

- Betplay **no ofrece una API pública**, así que las cuotas vienen de las casas que agrega API-Football. Son la referencia del mercado; la cuota exacta de Betplay puede variar unos centavos.
- El plan gratis de API-Football da **100 peticiones al día**. Por eso todo pasa por una caché en Neon (`api_cache`): en vivo 90 s, tablas 6 h, equipos 7 días, etc. Con varios usuarios mirando partidos en vivo vas a necesitar un plan pago o subir `LIVE_CACHE_SECONDS`.
- **Plan gratis**: solo da temporadas pasadas (hoy, 2022–2024). La app lo detecta sola: Estadísticas, Reportes y Análisis usan la última temporada permitida (con un aviso), y En vivo / Partidos / Cuotas / Predicciones muestran que el plan no incluye partidos actuales. Cada bloqueo se recuerda 6 h para no gastar la cuota. Para datos de hoy y en vivo hace falta un plan pago. Puedes fijar la temporada con `API_FOOTBALL_MAX_SEASON`.
- Las ligas seguidas están en `src/lib/football/leagues.ts` (Premier, LaLiga, Serie A, Bundesliga, Ligue 1, Portugal, Eredivisie, Champions, Europa League, Liga BetPlay, Liga MX, Argentina, Brasileirão, MLS, Chile, Ecuador, Perú, Libertadores, Sudamericana). Agrega o quita IDs ahí.

## Estructura

```
src/
  app/(auth)/          login y registro
  app/(app)/           pestañas (protegidas por sesión)
  app/actions/         server actions: auth y favoritos
  components/          UI: navegación, tarjetas, gráficas, panel de predicción
  db/                  esquema Drizzle + conexión (Neon o PGlite)
  lib/football/        proveedor real (API-Football), demo, caché, ligas
  lib/predict.ts       modelo Poisson
  lib/markets.ts       cuotas, mejor precio, valor
  lib/team-analytics.ts agregados, índices y textos de análisis
```
