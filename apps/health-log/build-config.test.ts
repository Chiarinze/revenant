import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pwaOptions } from "./pwa-config";

const root = __dirname;
const read = (file: string) => readFileSync(resolve(root, file), "utf8");

describe("build config", () => {
  it("wires the PWA plugin into vite.config.ts with the shared options", () => {
    const config = read("vite.config.ts");
    expect(config).toContain('from "vite-plugin-pwa"');
    expect(config).toContain("VitePWA(pwaOptions)");
    expect(config).toContain('from "./pwa-config"');
  });

  it("produces a manifest and a service worker that registers itself and precaches the shell", () => {
    expect(pwaOptions.manifest).toBeTruthy();
    expect(pwaOptions.registerType).toBe("autoUpdate");
    const patterns = pwaOptions.workbox?.globPatterns ?? [];
    for (const ext of ["js", "css", "html", "svg"]) {
      expect(patterns.some((p) => p.includes(ext))).toBe(true);
    }
    expect(pwaOptions.workbox?.navigateFallback).toBe("/index.html");
  });

  it("builds the app shell from index.html and main.tsx", () => {
    expect(read("index.html")).toContain("/src/main.tsx");
    expect(read("src/main.tsx")).toContain("./App");
  });
});

describe("deploy script", () => {
  const scripts = (JSON.parse(read("package.json")) as { scripts: Record<string, string> }).scripts;

  it("deploys dist to the revenant-health-log Pages project", () => {
    expect(scripts["deploy"]).toBe("wrangler pages deploy dist --project-name revenant-health-log");
  });

  it("is not run by build, test or typecheck", () => {
    for (const name of ["build", "test", "typecheck"]) {
      expect(scripts[name]).not.toContain("wrangler");
      expect(scripts[name]).not.toContain("deploy");
    }
  });
});
