import { describe, it, expect } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pwaOptions } from "./pwa-config";

const root = __dirname;

describe("PWA config", () => {
  const manifest = pwaOptions.manifest;
  if (manifest === false || manifest === undefined) throw new Error("manifest missing");

  it("installs as a standalone app", () => {
    expect(manifest.display).toBe("standalone");
    expect(manifest.name).toBe("Stock Book");
    expect(manifest.theme_color).toBeTruthy();
  });

  it("points every manifest icon at a file in public/", () => {
    expect((manifest.icons ?? []).length).toBeGreaterThan(0);
    for (const icon of manifest.icons ?? []) {
      expect(existsSync(resolve(root, "public", icon.src))).toBe(true);
    }
  });

  it("precaches the app shell and falls back to index.html offline", () => {
    const patterns = pwaOptions.workbox?.globPatterns ?? [];
    for (const ext of ["js", "css", "html"]) {
      expect(patterns.some((p) => p.includes(ext))).toBe(true);
    }
    expect(pwaOptions.workbox?.navigateFallback).toBe("/index.html");
  });
});

describe("deploy script", () => {
  it("deploys dist to the revenant-stock-book Pages project", () => {
    const pkg = JSON.parse(readFileSync(resolve(root, "package.json"), "utf8")) as {
      scripts: Record<string, string>;
    };
    expect(pkg.scripts["deploy"]).toBe(
      "wrangler pages deploy dist --project-name revenant-stock-book",
    );
  });
});
