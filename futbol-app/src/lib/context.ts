/**
 * Contexto del partido que el modelo no ve en los resultados.
 *
 * Estadios en altura (≥ ~2.000 m) de las ligas y copas que sigue la app. Alturas APROXIMADAS
 * (redondeadas a 50 m): sirven para avisar, no para calcular. Se reconocen por el nombre del estadio
 * que publica ESPN; si un estadio no aparece, agrega su patrón aquí.
 */
const HIGH_VENUES: { re: RegExp; meters: number; city: string }[] = [
  { re: /hernando siles/i, meters: 3600, city: "La Paz" },
  { re: /villa ingenio/i, meters: 4050, city: "El Alto" },
  { re: /garcilaso/i, meters: 3400, city: "Cusco" },
  { re: /estadio huancayo/i, meters: 3250, city: "Huancayo" },
  { re: /rodrigo paz|casa blanca|atahualpa|gonzalo pozo|ripalda/i, meters: 2850, city: "Quito" },
  { re: /la independencia/i, meters: 2800, city: "Tunja" },
  { re: /bellavista|echaleche/i, meters: 2600, city: "Ambato" },
  { re: /nemesio d[ií]ez|la bombonera de toluca/i, meters: 2650, city: "Toluca" },
  { re: /el camp[ií]n|nemesio camacho|metropolitano de techo/i, meters: 2600, city: "Bogotá" },
  { re: /banco guayaquil|independiente del valle/i, meters: 2500, city: "Sangolquí" },
  { re: /serrano aguilar/i, meters: 2550, city: "Cuenca" },
  { re: /departamental libertad/i, meters: 2550, city: "Pasto" },
  { re: /monumental (de la )?unsa|virgen de chapi/i, meters: 2350, city: "Arequipa" },
  { re: /azteca|estadio banorte|ciudad de los deportes|ol[ií]mpico universitario/i, meters: 2250, city: "Ciudad de México" },
  { re: /palogrande/i, meters: 2150, city: "Manizales" },
];

export function altitudeOf(venue?: string | null): { meters: number; city: string } | null {
  if (!venue) return null;
  const v = HIGH_VENUES.find((x) => x.re.test(venue));
  return v ? { meters: v.meters, city: v.city } : null;
}
