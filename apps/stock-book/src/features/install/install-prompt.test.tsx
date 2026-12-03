// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { InstallPrompt, InstallPromptView, type BeforeInstallPromptEvent } from "./install-prompt";
import { isNoticeDismissed } from "./dismiss-store";
import { createRoom, openPhone, resetIndexedDb } from "../../test-support/phones";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

beforeEach(() => localStorage.clear());
afterEach(cleanup);

const noop = () => undefined;

describe("InstallPromptView", () => {
  it("shows one short line while storage is not durable", () => {
    render(<InstallPromptView persisted={false} canInstall={false} onInstall={noop} onDismiss={noop} />);
    expect(screen.getByText("Storage not protected")).toBeTruthy();
    // The full text is not shown until the line is tapped.
    expect(screen.queryByText(/Storage may be cleared/)).toBeNull();
  });

  it("opens the full storage warning on tap and closes it again", () => {
    render(<InstallPromptView persisted={false} canInstall={false} onInstall={noop} onDismiss={noop} />);
    const line = screen.getByRole("button", { expanded: false });
    const panel = document.getElementById(line.getAttribute("aria-controls") as string);
    expect(panel).not.toBeNull();
    expect(line.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
    fireEvent.click(line);
    expect(panel?.textContent).toContain("Storage may be cleared");
    expect(screen.getByText(/Storage may be cleared by this device/)).toBeTruthy();
    expect(screen.getByText(/keeps your data safer/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { expanded: true }));
    expect(screen.queryByText(/Storage may be cleared/)).toBeNull();
  });

  it("has no Install button when the browser does not offer install", () => {
    render(<InstallPromptView persisted={false} canInstall={false} onInstall={noop} onDismiss={noop} />);
    expect(screen.queryByRole("button", { name: "Install" })).toBeNull();
  });

  it("shows the Install button when the browser offers install", () => {
    const onInstall = vi.fn();
    render(<InstallPromptView persisted={false} canInstall onInstall={onInstall} onDismiss={noop} />);
    fireEvent.click(screen.getByRole("button", { name: "Install" }));
    expect(onInstall).toHaveBeenCalledOnce();
  });

  it("offers install without a storage warning once storage is durable", () => {
    render(<InstallPromptView persisted canInstall onInstall={noop} onDismiss={noop} />);
    expect(screen.queryByText("Storage not protected")).toBeNull();
    expect(screen.getByText("Install for quick access")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Install" })).toBeTruthy();
  });

  it("shows nothing when storage is durable and install is not offered", () => {
    const { container } = render(
      <InstallPromptView persisted canInstall={false} onInstall={noop} onDismiss={noop} />,
    );
    expect(container.textContent).toBe("");
  });

  it("on iOS shows the manual steps and never an Install button", () => {
    render(<InstallPromptView persisted={false} canInstall={false} iosHint onInstall={noop} onDismiss={noop} />);
    expect(screen.getByText("Install: tap Share, then Add to Home Screen")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Install" })).toBeNull();
    expect(screen.queryByText("Storage not protected")).toBeNull();
  });

  it("on iOS shows the steps even when storage is durable, and can be dismissed", () => {
    const onDismiss = vi.fn();
    render(<InstallPromptView persisted canInstall={false} iosHint onInstall={noop} onDismiss={onDismiss} />);
    expect(screen.getByText(/Add to Home Screen/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(onDismiss).toHaveBeenCalledOnce();
  });

  it("on iOS still opens the storage details on tap when storage is not durable", () => {
    render(<InstallPromptView persisted={false} canInstall={false} iosHint onInstall={noop} onDismiss={noop} />);
    fireEvent.click(screen.getByRole("button", { expanded: false }));
    expect(screen.getByText(/Storage may be cleared by this device/)).toBeTruthy();
  });

  it("calls onDismiss from the close button", () => {
    const onDismiss = vi.fn();
    render(<InstallPromptView persisted={false} canInstall={false} onInstall={noop} onDismiss={onDismiss} />);
    fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(onDismiss).toHaveBeenCalledOnce();
  });
});

describe("InstallPrompt", () => {
  async function withPhone(run: (space: Parameters<typeof InstallPrompt>[0]["space"]) => Promise<void>) {
    resetIndexedDb();
    const { room, close } = await createRoom();
    const phone = await openPhone(room);
    try {
      await run(phone.space);
    } finally {
      cleanup();
      await phone.space.close();
      await close();
    }
  }

  it("shows Install only after beforeinstallprompt, then uses the browser's prompt", async () => {
    await withPhone(async (space) => {
      render(<InstallPrompt space={space} />);
      // No durable storage in tests, so the line is there, but not the button.
      expect(screen.getByText("Storage not protected")).toBeTruthy();
      expect(screen.queryByRole("button", { name: "Install" })).toBeNull();

      const prompt = vi.fn().mockResolvedValue(undefined);
      const event = Object.assign(new Event("beforeinstallprompt", { cancelable: true }), {
        prompt,
        userChoice: Promise.resolve({ outcome: "accepted" as const }),
      }) as BeforeInstallPromptEvent;
      act(() => void window.dispatchEvent(event));
      expect(event.defaultPrevented).toBe(true);

      fireEvent.click(screen.getByRole("button", { name: "Install" }));
      await waitFor(() => expect(prompt).toHaveBeenCalledOnce());
      await waitFor(() => expect(screen.queryByRole("button", { name: "Install" })).toBeNull());
    });
  });

  it("shows the iOS steps on an iPhone browser tab", async () => {
    const spy = vi
      .spyOn(navigator, "userAgent", "get")
      .mockReturnValue("Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) CriOS/124.0 Mobile/15E148");
    try {
      await withPhone(async (space) => {
        render(<InstallPrompt space={space} />);
        expect(screen.getByText("Install: tap Share, then Add to Home Screen")).toBeTruthy();
        expect(screen.queryByRole("button", { name: "Install" })).toBeNull();
      });
    } finally {
      spy.mockRestore();
    }
  });

  it("remembers on this phone that the line was dismissed", async () => {
    await withPhone(async (space) => {
      const first = render(<InstallPrompt space={space} />);
      fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
      expect(screen.queryByText("Storage not protected")).toBeNull();
      expect(isNoticeDismissed()).toBe(true);
      first.unmount();

      // A later visit does not show it again.
      render(<InstallPrompt space={space} />);
      expect(screen.queryByText("Storage not protected")).toBeNull();
    });
  });
});
