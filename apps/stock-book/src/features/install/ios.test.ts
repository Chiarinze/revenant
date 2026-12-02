import { describe, it, expect } from "vitest";
import { isIos, needsIosInstallHint, type PlatformInfo } from "./ios";

const base: PlatformInfo = {
  userAgent: "",
  platform: "",
  maxTouchPoints: 0,
  displayModeStandalone: false,
};

const SAFARI_IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1";
const CHROME_IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/124.0.0.0 Mobile/15E148 Safari/604.1";
const CHROME_ANDROID =
  "Mozilla/5.0 (Linux; Android 13; SM-A135F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36";

describe("isIos", () => {
  it("is true for Safari and Chrome on iPhone", () => {
    expect(isIos({ ...base, userAgent: SAFARI_IPHONE })).toBe(true);
    expect(isIos({ ...base, userAgent: CHROME_IPHONE })).toBe(true);
  });

  it("is true for an iPad that reports itself as a Mac", () => {
    expect(isIos({ ...base, userAgent: "Macintosh", platform: "MacIntel", maxTouchPoints: 5 })).toBe(true);
  });

  it("is false for a real Mac and for Android", () => {
    expect(isIos({ ...base, userAgent: "Macintosh", platform: "MacIntel", maxTouchPoints: 0 })).toBe(false);
    expect(isIos({ ...base, userAgent: CHROME_ANDROID, platform: "Linux armv81" })).toBe(false);
  });
});

describe("needsIosInstallHint", () => {
  it("is true on iOS in a browser tab", () => {
    expect(needsIosInstallHint({ ...base, userAgent: SAFARI_IPHONE })).toBe(true);
    expect(needsIosInstallHint({ ...base, userAgent: CHROME_IPHONE })).toBe(true);
  });

  it("is false once the app runs from the home screen", () => {
    expect(needsIosInstallHint({ ...base, userAgent: SAFARI_IPHONE, standalone: true })).toBe(false);
    expect(
      needsIosInstallHint({ ...base, userAgent: SAFARI_IPHONE, displayModeStandalone: true }),
    ).toBe(false);
  });

  it("is false off iOS", () => {
    expect(needsIosInstallHint({ ...base, userAgent: CHROME_ANDROID })).toBe(false);
  });
});
