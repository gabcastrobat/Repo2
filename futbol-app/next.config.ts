import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // PGlite (base de datos local de desarrollo) no debe empaquetarse.
  serverExternalPackages: ["@electric-sql/pglite"],
};

export default nextConfig;
