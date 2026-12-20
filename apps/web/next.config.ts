import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // MAX-DESIGN.md §0.3 G12 — dev indicator arayüzle çakışıyordu
  // ("Schweizerdeutsch" etiketinin ilk harfini kesiyordu).
  devIndicators: false,
  // ÇK (2026-11-21): lib/ikiz-ilerleme.ts imports the edge's pure twin rule (supabase/functions/_shared/lern-auswahl.ts, no
  // imports) so web and edge share ONE definition — that file lives outside apps/web.
  experimental: { externalDir: true },
  // Transpile workspace packages that ship raw TS (no build step) — @max/voice
  // and @max/prompts are consumed as source, not pre-compiled dist output.
  transpilePackages: ["@max/voice", "@max/prompts", "@max/db"],
  webpack(config) {
    // Workspace packages use NodeNext-style relative imports ("./foo.js")
    // that point at .ts source files (correct for tsc/tsx, needed for Node
    // ESM resolution) — webpack doesn't resolve that alias by default, so
    // teach it to try .ts/.tsx first when a .js specifier is requested.
    config.resolve.extensionAlias = {
      ".js": [".ts", ".tsx", ".js"],
    };
    return config;
  },
};

export default nextConfig;
