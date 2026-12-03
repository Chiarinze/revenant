import { useEffect, useState, type ReactNode } from "react";
import type { LucideIcon } from "lucide-react";

/** From this width up, the tabs move from the bottom of the screen to a left sidebar. */
export const WIDE_QUERY = "(min-width: 768px)";

function isWide(): boolean {
  return typeof window.matchMedia === "function" && window.matchMedia(WIDE_QUERY).matches;
}

/** True while the window is at least 768px wide. It follows window resizes. */
export function useWideScreen(): boolean {
  const [wide, setWide] = useState(isWide);
  useEffect(() => {
    if (typeof window.matchMedia !== "function") return undefined;
    const query = window.matchMedia(WIDE_QUERY);
    const update = () => setWide(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  return wide;
}

export interface AppTab<T extends string> {
  id: T;
  label: string;
  /** Shown next to the label, never instead of it. */
  icon: LucideIcon;
}

export interface AppLayoutProps<T extends string> {
  appName: string;
  tabs: readonly AppTab<T>[];
  /** The tab to highlight, or null when none is current. */
  active: T | null;
  onSelect: (id: T) => void;
  /** The sync status as a bar across the top. Shown below 768px. */
  topStatus: ReactNode;
  /** The sync status and pending count at the bottom of the sidebar. Shown from 768px up. */
  sidebarStatus: ReactNode;
  /** Shown above the main content, for example the install line. */
  banner?: ReactNode;
  /**
   * Shown outside the main content, for example a toast. From 768px up it is
   * placed at the top, centred on the main content column.
   */
  overlay?: ReactNode;
  children: ReactNode;
}

/**
 * The frame of an open space. Below 768px it is a phone-width column with
 * bottom tabs. From 768px up it is a left sidebar with the main content to
 * the right, up to max-w-3xl.
 */
export function AppLayout<T extends string>({
  appName,
  tabs,
  active,
  onSelect,
  topStatus,
  sidebarStatus,
  banner,
  overlay,
  children,
}: AppLayoutProps<T>) {
  const wide = useWideScreen();
  if (wide) {
    return (
      <div className="flex min-h-dvh">
        <aside className="sticky top-0 flex h-dvh w-60 shrink-0 flex-col border-r border-slate-200 bg-white">
          <p className="px-4 py-5 text-xl font-bold text-slate-900">{appName}</p>
          <nav aria-label="Main" className="flex flex-1 flex-col gap-1 px-2">
            {tabs.map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                aria-current={active === id ? "page" : undefined}
                onClick={() => onSelect(id)}
                className={`flex min-h-12 items-center gap-3 rounded-xl px-3 text-left text-base font-bold ${
                  active === id ? "bg-green-50 text-green-800" : "text-slate-700 hover:bg-slate-50"
                }`}
              >
                <Icon aria-hidden="true" className="h-5 w-5 shrink-0" />
                {label}
              </button>
            ))}
          </nav>
          <div className="border-t border-slate-200 px-4 py-3">{sidebarStatus}</div>
        </aside>
        <div className="min-w-0 flex-1">
          <div className="mx-auto flex min-h-dvh w-full max-w-3xl flex-col">
            {banner}
            <main className="flex-1 pb-8">{children}</main>
          </div>
        </div>
        {overlay !== undefined && overlay !== null && overlay !== false && (
          // Covers the area right of the sidebar (w-60), so its centre is the column's centre.
          <div
            data-testid="column-overlay"
            className="pointer-events-none fixed left-60 right-0 top-4 z-50 flex justify-center px-4"
          >
            <div className="pointer-events-auto w-full max-w-md">{overlay}</div>
          </div>
        )}
      </div>
    );
  }
  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col">
      {topStatus}
      {banner}
      <main className="flex-1 pb-24">{children}</main>
      {overlay}
      <nav
        aria-label="Main"
        className="fixed bottom-0 left-1/2 z-10 grid w-full max-w-md -translate-x-1/2 border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)]"
        style={{ gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))` }}
      >
        {tabs.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            aria-current={active === id ? "page" : undefined}
            onClick={() => onSelect(id)}
            className={`flex min-h-16 flex-col items-center justify-center gap-0.5 font-bold ${
              tabs.length > 3 ? "text-sm" : "text-base"
            } ${active === id ? "bg-green-50 text-green-800 underline underline-offset-4" : "text-slate-700"}`}
          >
            <Icon aria-hidden="true" className="h-5 w-5" />
            {label}
          </button>
        ))}
      </nav>
    </div>
  );
}
