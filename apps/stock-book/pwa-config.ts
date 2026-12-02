import type { VitePWAOptions } from "vite-plugin-pwa";

/**
 * The PWA settings, kept apart from `vite.config.ts` so a test can check them.
 * They decide whether the app installs and opens with no network.
 */
export const pwaOptions: Partial<VitePWAOptions> = {
  registerType: "autoUpdate",
  includeAssets: ["icon.svg", "icon-maskable.svg"],
  manifest: {
    name: "Stock Book",
    short_name: "Stock Book",
    description: "Your stock and sales book. Works without internet.",
    theme_color: "#15803d",
    background_color: "#f8fafc",
    display: "standalone",
    orientation: "portrait",
    start_url: "/",
    scope: "/",
    icons: [
      { src: "icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" },
      { src: "icon-maskable.svg", sizes: "any", type: "image/svg+xml", purpose: "maskable" },
    ],
  },
  workbox: {
    // Precache the whole app shell so it opens with no network.
    globPatterns: ["**/*.{js,css,html,svg,webmanifest}"],
    navigateFallback: "/index.html",
  },
};
