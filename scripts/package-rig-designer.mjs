import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = fileURLToPath(new URL("../", import.meta.url));
const buildDir = path.join(rootDir, "build");
const workDir = path.join(buildDir, ".rig-designer-standalone");
const outDir = path.join(workDir, "out");
const zipPath = path.join(buildDir, "rig-designer-toy.zip");
const nextBin = path.join(
  rootDir,
  "node_modules",
  ".bin",
  process.platform === "win32" ? "next.cmd" : "next",
);

function setupStandaloneApp() {
  rmSync(workDir, { recursive: true, force: true });
  mkdirSync(path.join(workDir, "pages"), { recursive: true });
  mkdirSync(path.join(workDir, "public"), { recursive: true });

  // Standalone Next.js config exporting ONLY the Rig Designer at /index.html
  // with relative assetPrefix so it runs cleanly inside any uploaded subdirectory.
  writeFileSync(
    path.join(workDir, "next.config.js"),
    `const path = require("path");
/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  swcMinify: true,
  output: "export",
  assetPrefix: ".",
  transpilePackages: ["antd-mobile"],
  experimental: {
    externalDir: true,
  },
  webpack: (config) => {
    config.resolve.modules = [
      path.resolve(__dirname, "../../node_modules"),
      ...(config.resolve.modules || ["node_modules"]),
    ];
    return config;
  },
};
module.exports = nextConfig;
`,
    "utf8",
  );

  writeFileSync(
    path.join(workDir, "tsconfig.json"),
    JSON.stringify(
      {
        extends: "../../tsconfig.json",
        compilerOptions: {
          baseUrl: ".",
        },
        include: [
          "next-env.d.ts",
          "pages/**/*.ts",
          "pages/**/*.tsx",
          "../../components/RigDesigner/**/*.ts",
          "../../components/RigDesigner/**/*.tsx",
          "../../components/Fov3D/**/*.ts",
          "../../components/Fov3D/**/*.tsx",
        ],
        exclude: ["node_modules"],
      },
      null,
      2,
    ),
    "utf8",
  );

  // Reuse the toy _document.tsx (lang="zh-CN" and relative ./favicon.ico).
  copyFileSync(
    path.join(rootDir, "pages", "_document.tsx"),
    path.join(workDir, "pages", "_document.tsx"),
  );

  const faviconSrc = path.join(rootDir, "public", "favicon.ico");
  if (existsSync(faviconSrc)) {
    copyFileSync(faviconSrc, path.join(workDir, "public", "favicon.ico"));
  }

  // Mount RigDesignerApp directly as "/" (index.html) in standalone mode.
  // Inline dynamic(Promise.resolve) keeps all chunks in index.html <script> tags
  // without runtime async chunk path edge cases under arbitrary subdirectory hosts.
  writeFileSync(
    path.join(workDir, "pages", "index.tsx"),
    `import dynamic from "next/dynamic";
import type { NextPage } from "next";
import RigDesignerApp from "../../../components/RigDesigner/RigDesignerApp";

const StandaloneRigDesignerPage: NextPage = () => <RigDesignerApp standalone />;

export default dynamic(() => Promise.resolve(StandaloneRigDesignerPage), { ssr: false });
`,
    "utf8",
  );
}

function verifyStandaloneExport() {
  const indexPath = path.join(outDir, "index.html");
  assert.ok(existsSync(indexPath), "standalone export must produce index.html");
  const html = readFileSync(indexPath, "utf8");

  // 1. Verify __NEXT_DATA__.page is "/"
  const nextDataMatch = html.match(
    /<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/,
  );
  assert.ok(nextDataMatch, "index.html must contain __NEXT_DATA__");
  const nextData = JSON.parse(nextDataMatch[1]);
  assert.equal(
    nextData.page,
    "/",
    `standalone index.html must serve route "/", got "${nextData.page}"`,
  );

  // 2. Verify all _next/ scripts & stylesheets resolve inside an uploaded subdirectory
  const base = new URL("https://example.com/toy/preview/demo/index.html");
  const assets = [...html.matchAll(/(?:src|href)="([^"]+)"/g)]
    .map((m) => m[1])
    .filter((u) => u.includes("_next/"));
  assert.ok(assets.length > 0, "export must include scripts and styles");
  for (const asset of assets) {
    const resolved = new URL(asset, base);
    assert.ok(
      resolved.pathname.startsWith("/toy/preview/demo/"),
      `Escapes upload directory: ${asset}`,
    );
    const rel = resolved.pathname.slice("/toy/preview/demo/".length);
    assert.ok(existsSync(path.join(outDir, rel)), `Missing asset: ${asset}`);
  }

  // 3. Verify no extra pages (no guide, no zh, no rig-designer.html) or cross-page links
  const entries = readdirSync(outDir);
  assert.ok(
    !entries.some((name) => /^(guide|zh|rig-designer)(\.|$)/.test(name)),
    `unexpected extra routes in standalone export: ${entries.join(", ")}`,
  );
  assert.doesNotMatch(html, /href="[^"]*\/guide(?:[\/"])/);
  assert.doesNotMatch(html, /href="[^"]*\/rig-designer(?:[\/"])/);
  assert.ok(
    !existsSync(path.join(outDir, "assets")),
    "standalone rig-designer export should not bundle unused FOV calculator images",
  );
}

try {
  mkdirSync(buildDir, { recursive: true });
  setupStandaloneApp();

  console.log("Building standalone Rig Designer export...");
  execFileSync(nextBin, ["build", workDir], {
    cwd: rootDir,
    stdio: "inherit",
    env: { ...process.env, NODE_ENV: "production" },
  });

  // Remove Next.js default 404.html so the zip root exposes strictly index.html + _next/ + favicon.ico
  rmSync(path.join(outDir, "404.html"), { force: true });
  rmSync(path.join(outDir, "404"), { recursive: true, force: true });

  verifyStandaloneExport();
  console.log("Standalone export verification passed.");

  rmSync(zipPath, { force: true });
  execFileSync("zip", ["-q", "-r", zipPath, "."], { cwd: outDir });
  execFileSync("unzip", ["-tq", zipPath], { stdio: "inherit" });
  console.log(`Rig Designer HTML ZIP: ${zipPath} (${statSync(zipPath).size} bytes)`);
} finally {
  rmSync(workDir, { recursive: true, force: true });
}
