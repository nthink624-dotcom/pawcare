import type { NextConfig } from "next";

import path from "node:path";

const localPreviewDistDir = process.env.PETMANAGER_LOCAL_PREVIEW_DIST_DIR;
const mobileImportLoader = path.join(__dirname, "scripts/resolve-mobile-imports.cjs");
const mobileSource = path.resolve(__dirname, "../mobile/src");
const mobileEntryAlias = "@petmanager/local-mobile";
const mobileEntry = "./src/app/owner/mobile/local-mobile.jsx";
const mobileHost = [{ type: "host" as const, value: "app\\.petmanager\\.co\\.kr" }];
const mobileWebRoutes = [
  "/login",
  "/login/find-email",
  "/login/reset",
  "/signup",
  "/m/intro",
  "/admin/alimtalk",
  "/demo/book",
  "/demo/book/info",
  "/demo/book/manage",
  "/demo/book/start",
  "/demo/owner",
  "/demo/staff-mobile",
  "/owner/demo",
  "/owner/mobile/mongshop",
  "/owner/web-preview",
];

const nextConfig: NextConfig = {
  turbopack: {
    root: path.resolve(__dirname, "../.."),
    resolveAlias: { [mobileEntryAlias]: mobileEntry },
    rules: {
      "*.ts": { condition: { path: /(?:^|\/)mobile\/src\// }, loaders: [mobileImportLoader] },
      "*.tsx": { condition: { path: /(?:^|\/)mobile\/src\// }, loaders: [mobileImportLoader] },
    },
  },
  webpack(config) {
    config.resolve.alias[mobileEntryAlias] = path.resolve(__dirname, mobileEntry);
    config.module.rules.unshift({
      test: /\.tsx?$/,
      include: mobileSource,
      enforce: "pre",
      use: mobileImportLoader,
    });
    return config;
  },
  outputFileTracingRoot: path.resolve(__dirname, "../.."),
  transpilePackages: ["@petmanager/shared"],
  // A running local preview serves this immutable copied generation, not the
  // mutable .next directory that ordinary builds replace.
  distDir: localPreviewDistDir || ".next",
  typedRoutes: true,
  devIndicators: false,
  allowedDevOrigins: ["localhost", "127.0.0.1", "192.168.0.226"],
  images: {
    qualities: [75, 90],
  },
  async headers() {
    return [
      { source: "/owner", headers: [{ key: "X-PetManager-Public-Owner-Shell", value: "1" }] },
      { source: "/owner/mobile", headers: [{ key: "X-PetManager-Public-Owner-Shell", value: "1" }] },
      {
        source: "/demo/owner-mobile",
        headers: [{
          key: "Content-Security-Policy",
          value: "frame-ancestors 'self' https://www.petmanager.co.kr https://petmanager.co.kr https://app.petmanager.co.kr",
        }],
      },
    ];
  },
  env: {
    NEXT_PUBLIC_PETMANAGER_UNIFIED_WEB: "1",
    NEXT_PUBLIC_VERCEL_ENV:
      process.env.VERCEL_ENV || process.env.NEXT_PUBLIC_VERCEL_ENV || "",
  },
  async redirects() {
    return [
      { source: "/", has: mobileHost, destination: "/login?next=/owner/mobile", permanent: false },
      { source: "/owner", has: mobileHost, destination: "/owner/mobile", permanent: false },
    ];
  },
  async rewrites() {
    return {
      beforeFiles: mobileWebRoutes.map(source => ({
        source,
        has: mobileHost,
        destination: `/mobile-web${source}`,
      })),
      afterFiles: [],
      fallback: [],
    };
  },
};

export default nextConfig;
