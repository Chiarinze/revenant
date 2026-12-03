/** The parts of `navigator` and `window` that the iOS check reads. */
export interface PlatformInfo {
  userAgent: string;
  platform: string;
  maxTouchPoints: number;
  /** Set by Safari when the page runs from the home screen. */
  standalone?: boolean | undefined;
  /** `true` when the page runs in an installed window. */
  displayModeStandalone: boolean;
}

/**
 * iPhone, iPod and iPad, in Safari or in any other iOS browser (Chrome,
 * Firefox and others all use Safari's engine and cannot install the app
 * themselves). iPadOS 13 and later reports itself as a Mac, so a Mac with a
 * touch screen counts as an iPad.
 */
export function isIos(info: PlatformInfo): boolean {
  if (/iPhone|iPad|iPod/.test(info.userAgent)) return true;
  return info.platform === "MacIntel" && info.maxTouchPoints > 1;
}

/** `true` when the app already runs from the home screen. */
export function isStandalone(info: PlatformInfo): boolean {
  return info.standalone === true || info.displayModeStandalone;
}

/** iOS never offers `beforeinstallprompt`, so people there need the manual steps. */
export function needsIosInstallHint(info: PlatformInfo = currentPlatform()): boolean {
  return isIos(info) && !isStandalone(info);
}

function currentPlatform(): PlatformInfo {
  const nav = navigator as Navigator & { standalone?: boolean };
  return {
    userAgent: nav.userAgent,
    platform: nav.platform,
    maxTouchPoints: nav.maxTouchPoints,
    standalone: nav.standalone,
    displayModeStandalone:
      typeof window.matchMedia === "function" &&
      window.matchMedia("(display-mode: standalone)").matches,
  };
}
