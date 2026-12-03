import { defineConfig } from "vitest/config";
// Tests that touch the DOM start with `// @vitest-environment jsdom`.
// Everything else runs in node, with IndexedDB shimmed by fake-indexeddb.
export default defineConfig({
  test: {
    environment: "node",
    globals: true,
    setupFiles: ["./src/test-setup.ts"],
    testTimeout: 15000,
    include: ["src/**/*.test.{ts,tsx}", "pwa-config.test.ts", "build-config.test.ts"],
  },
});
