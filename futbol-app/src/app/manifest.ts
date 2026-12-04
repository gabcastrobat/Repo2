import type { MetadataRoute } from "next";

// Manifest de la app web: sin esto el navegador no ofrece "Instalar app"
// ni "Agregar a la pantalla de inicio" como app independiente.
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Tribuna · Estadísticas de fútbol en vivo",
    short_name: "Tribuna",
    description: "Partidos en vivo de Europa y América, cuotas, estadísticas, reportes y predicciones basadas en datos.",
    lang: "es",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#0a0e13",
    theme_color: "#0a0e13",
    categories: ["sports"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
