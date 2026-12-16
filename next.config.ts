import type { NextConfig } from "next";
import path from "node:path";

// Static export for GitHub Pages. PAGES_BASE="/hookium" in the Pages build, empty locally.
const base = process.env.PAGES_BASE ?? "";
const nextConfig: NextConfig = {
  output: "export",
  distDir: process.env.NEXT_DIST_DIR ?? ".next",
  basePath: base || undefined,
  trailingSlash: true,
  images: { unoptimized: true },
  poweredByHeader: false,
  devIndicators: false,
  env: { NEXT_PUBLIC_BASE: base },
  turbopack: { root: path.join(__dirname) },
};

export default nextConfig;
