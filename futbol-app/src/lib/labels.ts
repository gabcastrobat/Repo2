export const STAT_LABELS: Record<string, string> = {
  "Ball Possession": "Posesión",
  expected_goals: "Goles esperados (xG)",
  "Total Shots": "Tiros totales",
  "Shots on Goal": "Tiros a puerta",
  "Shots off Goal": "Tiros desviados",
  "Blocked Shots": "Tiros bloqueados",
  "Shots insidebox": "Tiros dentro del área",
  "Shots outsidebox": "Tiros fuera del área",
  "Corner Kicks": "Córners",
  Fouls: "Faltas",
  Offsides: "Fueras de juego",
  "Yellow Cards": "Tarjetas amarillas",
  "Red Cards": "Tarjetas rojas",
  "Goalkeeper Saves": "Atajadas",
  "Total passes": "Pases",
  "Passes accurate": "Pases precisos",
  "Passes %": "Precisión de pase",
  goals_prevented: "Goles evitados",
};

export const STAT_ORDER = Object.keys(STAT_LABELS);

export const MARKET_LABELS: Record<string, string> = {
  "Match Winner": "1X2 · Resultado final",
  "Fulltime Result": "1X2 · Resultado final",
  "Double Chance": "Doble oportunidad",
  "Goals Over/Under": "Total de goles",
  "Over/Under Line": "Total de goles",
  "Both Teams Score": "Ambos marcan",
  "Both Teams To Score": "Ambos marcan",
  "Home/Away": "Ganador (sin empate)",
  "Asian Handicap": "Hándicap asiático",
  "Handicap Result": "Hándicap europeo",
  "Exact Score": "Marcador exacto",
  "Correct Score": "Marcador exacto",
  "First Half Winner": "Ganador 1er tiempo",
  "Second Half Winner": "Ganador 2º tiempo",
  "Goals Over/Under First Half": "Goles 1er tiempo",
  "HT/FT Double": "Medio tiempo / Final",
  "Total - Home": "Goles del local",
  "Total - Away": "Goles del visitante",
  "Corners Over Under": "Córners (más/menos)",
  "Corners 1x2": "Córners 1X2",
  "Cards Over/Under": "Tarjetas (más/menos)",
  "Odd/Even": "Goles par/impar",
  "Clean Sheet - Home": "Valla invicta local",
  "Clean Sheet - Away": "Valla invicta visitante",
  "Win to Nil - Home": "Local gana sin recibir",
  "Win to Nil - Away": "Visitante gana sin recibir",
};

/** Mercados que se muestran primero (los típicos de Betplay). */
export const MARKET_PRIORITY = [
  "Match Winner", "Fulltime Result", "Double Chance", "Goals Over/Under", "Over/Under Line", "Both Teams Score", "Both Teams To Score",
  "Home/Away", "Asian Handicap", "Handicap Result", "Corners Over Under", "Cards Over/Under", "Exact Score", "Correct Score",
  "First Half Winner", "Goals Over/Under First Half", "HT/FT Double",
];

export function valueLabel(v: string, home = "Local", away = "Visitante") {
  const s = v.trim();
  const map: Record<string, string> = { Home: home, Draw: "Empate", Away: away, Yes: "Sí", No: "No", "Home/Draw": "1X", "Home/Away": "12", "Draw/Away": "X2", Odd: "Impar", Even: "Par" };
  if (map[s]) return map[s];
  return s
    .replace(/^Over\b/, "Más de")
    .replace(/^Under\b/, "Menos de")
    .replace(/^Home\b/, home)
    .replace(/^Away\b/, away)
    .replace(/^Draw\b/, "Empate");
}

export const CONFIDENCE_TONE = { alta: "win", media: "warn", baja: "neutral" } as const;
