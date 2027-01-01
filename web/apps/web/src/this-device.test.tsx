// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { act } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { chooseOk, chosenOkButton, okButtonKey } from "./controller-choice.ts";
import { keepInstallOffers } from "./install-offer.ts";
import { chooseMagnification, postersARowKey } from "./magnification.ts";
import {
  buttonNamed,
  buttonWithText,
  click,
  enter,
  fire,
  mount,
  servedBy,
  settleUntil,
  submit,
  type Heard,
  type Mounted,
} from "./test-dom.tsx";
import type { Me } from "./signed-in-me.ts";
import { television } from "./test-fixtures.ts";
import { withServices } from "./test-services.tsx";
import { ThisDevice } from "./this-device.tsx";

let mounted: Mounted | undefined;

afterEach(() => {
  vi.restoreAllMocks();
  mounted?.unmount();
  mounted = undefined;
});

const laptop = television({ id: 5, name: "Karl's laptop", isThisDevice: true });

/** Fires event at the window, the page drawn anew for what it changes. */
function onWindow(event: Event): void {
  act(() => {
    window.dispatchEvent(event);
  });
}

/** Presses element, the page drawn anew for what the press changes; no await before the press. */
function pressed(element: HTMLElement | undefined): void {
  act(() => {
    element?.click();
  });
}

/** The browser's offer to install made (install-offer.ts), its prompt answering as given. */
function offered(answer: () => Promise<unknown>): ReturnType<typeof vi.fn> {
  const prompt = vi.fn(answer);
  const offer = new Event("beforeinstallprompt", { cancelable: true });
  Object.defineProperty(offer, "prompt", { value: prompt });
  onWindow(offer);
  return prompt;
}

/** Who is signed in, the device's own subtitle style as given (D658 §2), none where undefined. */
function signedIn(subtitleStyle?: "automatic" | "simple" | "full"): Me {
  return {
    id: 1,
    name: "owner",
    role: "user",
    isAdmin: false,
    rights: ["browse", "signOut"],
    canManageAccount: true,
    canHostWatchTogether: false,
    canLinkTrakt: false,
    hasNoLibrary: false,
    preferences: {
      isDialogueBoostOn: false,
      limitedNetworkCapKbps: 1296,
      isAutoplayOn: true,
      soundRangeMode: "full",
      leftOutOfHomeLibraryIds: [],
      libraryOrder: { libraryIds: [], favoriteCount: 0 },
      ...(subtitleStyle === undefined ? {} : { subtitleStyle }),
    },
  };
}

/** The page reads who is signed in, for the device's subtitle style. */
const me = { "GET /me": [200, signedIn()] } as const;

/** − + and Default, then the examples, a step of the space scale apart (the owner, 2026-12-25). */
function expectSettingThenExamples(
  setting: Element | null | undefined,
  container: HTMLElement,
): void {
  expect(setting?.className).toBe("stack layout-space-3");
  expect(setting?.firstElementChild).toBe(buttonNamed(container, "Smaller posters")?.parentElement);
  expect(setting?.lastElementChild?.className).toBe("example-posters");
}

describe("the This device page", () => {
  it("shows this device alone, and changes its name, asking nothing of how it makes sound (D336 §4)", async () => {
    const heard: Heard[] = [];
    const services = servedBy(
      {
        ...me,
        "GET /me/devices": [200, { devices: [television(), laptop] }],
        "PUT /me/devices/5": [204, undefined],
      },
      heard,
    );
    services.session.signIn("token", { deviceId: 5 });
    mounted = await mount(withServices(<ThisDevice />, services));
    const text = mounted.container.textContent;
    expect(text).toContain("Karl's laptop");
    expect(text).not.toContain("Living room TV");
    expect(text).not.toContain("Headphones");
    expect(mounted.container.querySelector("button[aria-pressed]")).toBeNull();
    await click(buttonWithText(mounted.container, "Rename"));
    await enter(mounted.container.querySelector("input"), "Desk");
    await submit(mounted.container.querySelector("form"));
    expect(
      heard.filter((each) => each.methodAndPath === "PUT /me/devices/5").map((each) => each.body),
    ).toEqual([{ name: "Desk" }]);
  });

  it("saves a new name as it is left, with no Save, and says Saved (Q5)", async () => {
    const heard: Heard[] = [];
    const services = servedBy(
      {
        ...me,
        "GET /me/devices": [200, { devices: [laptop] }],
        "PUT /me/devices/5": [204, undefined],
      },
      heard,
    );
    services.session.signIn("token", { deviceId: 5 });
    mounted = await mount(withServices(<ThisDevice />, services));
    await click(buttonWithText(mounted.container, "Rename"));
    const field = mounted.container.querySelector("input");
    expect(document.activeElement).toBe(field);
    expect(buttonWithText(mounted.container, "Save")).toBeUndefined();
    expect(mounted.container.textContent).not.toContain("Saved");
    await enter(field, "Desk");
    await fire(field, new FocusEvent("focusout", { bubbles: true }));
    expect(
      heard.filter((each) => each.methodAndPath === "PUT /me/devices/5").map((each) => each.body),
    ).toEqual([{ name: "Desk" }]);
    expect(mounted.container.querySelector("output")?.textContent).toBe("Saved");
  });

  it("saves once on Enter and gives focus back to Rename; an unchanged name saves nothing", async () => {
    const heard: Heard[] = [];
    const services = servedBy(
      {
        ...me,
        "GET /me/devices": [200, { devices: [laptop] }],
        "PUT /me/devices/5": [204, undefined],
      },
      heard,
    );
    services.session.signIn("token", { deviceId: 5 });
    mounted = await mount(withServices(<ThisDevice />, services));
    await click(buttonWithText(mounted.container, "Rename"));
    await submit(mounted.container.querySelector("form"));
    expect(heard.filter((each) => each.methodAndPath === "PUT /me/devices/5")).toEqual([]);
    expect(document.activeElement).toBe(buttonWithText(mounted.container, "Rename"));
    await click(buttonWithText(mounted.container, "Rename"));
    const field = mounted.container.querySelector("input");
    await enter(field, "Desk");
    await submit(mounted.container.querySelector("form"));
    await fire(field, new FocusEvent("focusout", { bubbles: true }));
    expect(heard.filter((each) => each.methodAndPath === "PUT /me/devices/5")).toHaveLength(1);
    expect(document.activeElement).toBe(buttonWithText(mounted.container, "Rename"));
  });

  it("says so when this browser is not one of the person's devices", async () => {
    const services = servedBy({ ...me, "GET /me/devices": [200, { devices: [television()] }] });
    services.session.signIn("token");
    mounted = await mount(withServices(<ThisDevice />, services));
    expect(mounted.container.textContent).toContain("This browser is not one of your devices");
  });

  // D838 K74 (answer 8.3): the choice shows where a pad is connected or one is kept, decided on
  // arrival, and stays drawn until the page is left.
  it("keeps which face button of a controller is OK in the browser, offered only with a pad or a kept choice", async () => {
    const services = servedBy({ ...me, "GET /me/devices": [200, { devices: [laptop] }] });
    services.session.signIn("token");
    chooseOk("automatic");
    mounted = await mount(withServices(<ThisDevice />, services));
    const choice = (value: string): HTMLInputElement | null =>
      mounted?.container.querySelector<HTMLInputElement>(
        `input[name="controller-ok"][value="${value}"]`,
      ) ?? null;
    expect(choice("automatic")).toBeNull();
    mounted.unmount();
    chooseOk("bottom");
    mounted = await mount(withServices(<ThisDevice />, services));
    expect(choice("bottom")?.checked).toBe(true);

    expect(mounted.container.textContent).toContain("The right button");
    await click(choice("right"));
    expect(choice("right")?.checked).toBe(true);
    expect(localStorage.getItem(okButtonKey)).toBe("right");
    expect(chosenOkButton()).toBe("right");
    await click(choice("automatic"));
    expect(localStorage.getItem(okButtonKey)).toBeNull();
    expect(chosenOkButton()).toBeUndefined();
    expect(choice("automatic")?.checked).toBe(true);
  });

  it("draws the whole page at the posters a row chosen at once, the device's own until chosen (the owner, 2026-12-13)", async () => {
    // A computer's 1920-pixel screen and mouse: nine posters a row its own.
    vi.stubGlobal("screen", { width: 1920, height: 1080 });
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: false,
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
    chooseMagnification("automatic");
    const services = servedBy({ ...me, "GET /me/devices": [200, { devices: [laptop] }] });
    services.session.signIn("token");
    mounted = await mount(withServices(<ThisDevice />, services));
    const { container } = mounted;
    const posterWidth = (): string =>
      document.documentElement.style.getPropertyValue("--poster-width");
    const heading = [...container.querySelectorAll("h2")].find(
      (each) => each.textContent === "Poster size",
    );
    expectSettingThenExamples(heading?.nextElementSibling?.nextElementSibling, container);
    expect(heading?.nextElementSibling?.textContent).toBe(
      "How large this device draws posters and the text under them, and nothing else. Smaller posters fit more in a row. Kept in this browser.",
    );
    expect(posterWidth()).toBe("183px");
    expect(buttonWithText(container, "Default")?.getAttribute("aria-disabled")).toBe("true");
    await click(buttonNamed(container, "Smaller posters"));
    await click(buttonNamed(container, "Smaller posters"));
    // Eleven across 1920 less a 2rem margin, the navigation's 4.75rem rail, a 4rem gutter and ten
    // 0.75rem gaps.
    expect(posterWidth()).toBe("148px");
    expect(localStorage.getItem(postersARowKey)).toBe("11");
    expect(buttonWithText(container, "Default")?.getAttribute("aria-disabled")).not.toBe("true");
    await click(buttonWithText(container, "Default"));
    expect(posterWidth()).toBe("183px");
    expect(localStorage.getItem(postersARowKey)).toBeNull();
    vi.unstubAllGlobals();
    document.documentElement.removeAttribute("style");
  });

  it("sets this device's Audio delay from the offset kept with it, and keeps a step with it (R62)", async () => {
    const heard: Heard[] = [];
    const services = servedBy(
      {
        "GET /me": [200, signedIn()],
        "GET /me/devices": [200, { devices: [{ ...laptop, soundOffsetMs: -200 }] }],
        "PUT /me/devices/5": [204, undefined],
      },
      heard,
    );
    services.session.signIn("token", { deviceId: 5 });
    mounted = await mount(withServices(<ThisDevice />, services));
    const page = mounted.container;
    await settleUntil(() => page.textContent.includes("200 ms earlier"));
    expect(page.querySelector(".setting-line")?.textContent).toContain("Audio delay");
    await click(buttonNamed(page, "Sound 50 ms later"));
    await settleUntil(() => heard.some((each) => each.methodAndPath === "PUT /me/devices/5"));
    expect(
      heard.filter((each) => each.methodAndPath === "PUT /me/devices/5").map((each) => each.body),
    ).toEqual([{ soundOffsetMs: -150 }]);
  });

  it("keeps this device's own subtitle style, the built-in one shown until chosen (D658 §2, §3)", async () => {
    const heard: Heard[] = [];
    const services = servedBy(
      {
        "GET /me": [
          [200, signedIn()],
          [200, signedIn("full")],
        ],
        "GET /me/devices": [200, { devices: [laptop] }],
        "PUT /me/preferences": [204, undefined],
      },
      heard,
    );
    services.session.signIn("token", { deviceId: 5 });
    mounted = await mount(withServices(<ThisDevice />, services));
    const choice = (value: string): HTMLInputElement | null =>
      mounted?.container.querySelector<HTMLInputElement>(
        `input[name="subtitle-style"][value="${value}"]`,
      ) ?? null;
    // Not a television: Automatic until chosen.
    expect(choice("automatic")?.checked).toBe(true);
    await click(choice("full"));
    expect(
      heard.filter((each) => each.methodAndPath === "PUT /me/preferences").map((each) => each.body),
    ).toEqual([{ subtitleStyle: "full" }]);
    expect(choice("full")?.checked).toBe(true);
  });

  it("shows Simple as a television's subtitle style until one is chosen on it (D658 §3)", async () => {
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue(
      "Mozilla/5.0 (Linux; Android 9; AFTMM Build/PS7633) AppleWebKit/537.36 (KHTML, like Gecko) Silk/112.3.1 like Chrome/112.0.5615.213 Safari/537.36",
    );
    const services = servedBy({ ...me, "GET /me/devices": [200, { devices: [laptop] }] });
    services.session.signIn("token", { deviceId: 5 });
    mounted = await mount(withServices(<ThisDevice />, services));
    expect(
      mounted.container.querySelector<HTMLInputElement>('input[name="subtitle-style"]:checked')
        ?.value,
    ).toBe("simple");
  });

  describe("Install Orpheum (D715 §2–§4)", () => {
    /** Gives the browser a faked `navigator.install` answering as given; takes it away again after. */
    function withInstallCall(answer: () => Promise<void>): ReturnType<typeof vi.fn> {
      const install = vi.fn(answer);
      Object.defineProperty(Navigator.prototype, "install", {
        value: install,
        configurable: true,
        writable: true,
      });
      return install;
    }

    beforeAll(() => {
      keepInstallOffers(window);
    });

    afterEach(() => {
      Reflect.deleteProperty(Navigator.prototype, "install");
      vi.unstubAllGlobals();
      // Any offer kept goes, as with an install.
      onWindow(new Event("appinstalled"));
    });

    /** The page drawn for a signed-in laptop, its container. */
    async function drawn(): Promise<HTMLElement> {
      const services = servedBy({ ...me, "GET /me/devices": [200, { devices: [laptop] }] });
      services.session.signIn("token", { deviceId: 5 });
      mounted = await mount(withServices(<ThisDevice />, services));
      return mounted.container;
    }

    it("offers to install, saying what installing gives, where the browser has the call", async () => {
      withInstallCall(() => Promise.resolve());
      const container = await drawn();
      const button = buttonWithText(container, "Install Orpheum web app");
      expect(button).toBeDefined();
      expect(button?.parentElement?.textContent).toBe(
        "Install Orpheum web appOrpheum gets its own window and its own icon.",
      );
    });

    it("stands a step of the space scale under the name's row, not against it", async () => {
      withInstallCall(() => Promise.resolve());
      const container = await drawn();
      const row = buttonWithText(container, "Install Orpheum web app")?.parentElement;
      const column = row?.parentElement;
      expect(column?.className).toBe("stack layout-space-3");
      const above = column?.querySelector<HTMLElement>(":scope > :first-child");
      expect(above).not.toBe(row);
      expect(
        above === null || above === undefined ? undefined : buttonWithText(above, "Rename"),
      ).toBeDefined();
    });

    it("draws no button where the browser has no install call", async () => {
      const container = await drawn();
      expect(buttonWithText(container, "Install Orpheum web app")).toBeUndefined();
      expect(container.textContent).not.toContain("its own window");
    });

    it("draws no button where the page is already the installed app", async () => {
      withInstallCall(() => Promise.resolve());
      vi.stubGlobal("matchMedia", (query: string) => ({
        matches: query === "(display-mode: standalone)",
        media: query,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
      }));
      const container = await drawn();
      expect(buttonWithText(container, "Install Orpheum web app")).toBeUndefined();
    });

    it("draws no button inside a frame", async () => {
      withInstallCall(() => Promise.resolve());
      vi.spyOn(window, "top", "get").mockReturnValue(null);
      const container = await drawn();
      expect(buttonWithText(container, "Install Orpheum web app")).toBeUndefined();
    });

    it("asks nothing as the page arrives, and asks once, in the press itself, with no argument", async () => {
      const install = withInstallCall(() => Promise.resolve());
      const container = await drawn();
      expect(install).not.toHaveBeenCalled();
      buttonWithText(container, "Install Orpheum web app")?.click();
      // Before any await: the call needs the press's activation.
      expect(install).toHaveBeenCalledTimes(1);
      expect(install.mock.calls[0]).toEqual([]);
    });

    it("offers to install once the browser offers to, after the page is drawn, where it has no call", async () => {
      const container = await drawn();
      expect(buttonWithText(container, "Install Orpheum web app")).toBeUndefined();
      offered(() => Promise.resolve({ outcome: "accepted" }));
      expect(buttonWithText(container, "Install Orpheum web app")?.parentElement?.textContent).toBe(
        "Install Orpheum web appOrpheum gets its own window and its own icon.",
      );
    });

    it("asks nothing as the offer comes, and shows its prompt once, in the press itself", async () => {
      const container = await drawn();
      const prompt = offered(() => Promise.resolve({ outcome: "accepted" }));
      expect(prompt).not.toHaveBeenCalled();
      pressed(buttonWithText(container, "Install Orpheum web app"));
      expect(prompt).toHaveBeenCalledTimes(1);
      // A prompt is shown once: the button goes until the browser offers again.
      expect(buttonWithText(container, "Install Orpheum web app")).toBeUndefined();
    });

    it("draws no button for an offer once the client is installed by another way", async () => {
      const container = await drawn();
      offered(() => Promise.resolve({ outcome: "accepted" }));
      onWindow(new Event("appinstalled"));
      expect(buttonWithText(container, "Install Orpheum web app")).toBeUndefined();
    });

    it("draws no button for an offer where the page is already the installed app", async () => {
      vi.stubGlobal("matchMedia", (query: string) => ({
        matches: query === "(display-mode: standalone)",
        media: query,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
      }));
      const container = await drawn();
      offered(() => Promise.resolve({ outcome: "accepted" }));
      expect(buttonWithText(container, "Install Orpheum web app")).toBeUndefined();
    });

    it("installs by navigator.install where the browser has it and offers too, the offer kept", async () => {
      const install = withInstallCall(() => Promise.resolve());
      const container = await drawn();
      const prompt = offered(() => Promise.resolve({ outcome: "accepted" }));
      pressed(buttonWithText(container, "Install Orpheum web app"));
      expect(install).toHaveBeenCalledTimes(1);
      expect(prompt).not.toHaveBeenCalled();
    });

    it("says nothing when the person says no to the offer's prompt", async () => {
      const logged = vi.spyOn(console, "error");
      const container = await drawn();
      offered(() => Promise.reject(new DOMException("Declined", "AbortError")));
      await click(buttonWithText(container, "Install Orpheum web app"));
      await Promise.resolve();
      expect(container.querySelectorAll('[role="alert"]')).toHaveLength(0);
      expect(logged).not.toHaveBeenCalled();
    });

    it("says nothing when the person says no", async () => {
      withInstallCall(() => Promise.reject(new DOMException("Declined", "AbortError")));
      const logged = vi.spyOn(console, "error");
      const container = await drawn();
      const before = container.textContent;
      await click(buttonWithText(container, "Install Orpheum web app"));
      await Promise.resolve();
      expect(container.textContent).toBe(before);
      expect(
        [...container.querySelectorAll('[role="alert"], [role="status"], output')].filter(
          (each) => each.closest(".setting-line") === null,
        ),
      ).toEqual([]);
      expect(logged).not.toHaveBeenCalled();
    });
  });

  // The sound timing test sets this device's sound offset, so it is a page of this one's (the owner,
  // 2026-11-06), for everyone now the device lab is gone (D555 §12; the owner, 2026-11-25).
  it("offers a television alone to calibrate its display, asking for full screen as it goes (D814)", async () => {
    const asked = vi.fn(() => Promise.resolve());
    Object.defineProperty(document.documentElement, "requestFullscreen", {
      configurable: true,
      value: asked,
    });
    const services = servedBy({ ...me, "GET /me/devices": [200, { devices: [laptop] }] });
    services.session.signIn("token", { deviceId: 5 });
    mounted = await mount(withServices(<ThisDevice />, services));
    expect(buttonWithText(mounted.container, "Calibrate display")).toBeUndefined();
    mounted.unmount();
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue(
      "Mozilla/5.0 (Linux; Android 9; AFTMM Build/PS7633) AppleWebKit/537.36 (KHTML, like Gecko) Silk/112.3.1 like Chrome/112.0.5615.213 Safari/537.36",
    );
    mounted = await mount(withServices(<ThisDevice />, services));
    expect(mounted.container.textContent).toContain("Screen edges");
    await click(buttonWithText(mounted.container, "Calibrate display"));
    expect(asked).toHaveBeenCalledTimes(1);
    expect(services.navigation.route()).toEqual({ screen: "calibrate-display" });
    Reflect.deleteProperty(document.documentElement, "requestFullscreen");
  });

  it("leads to the sound timing test for everyone, and to no device lab", async () => {
    const services = servedBy({ ...me, "GET /me/devices": [200, { devices: [laptop] }] });
    services.session.signIn("token");
    mounted = await mount(withServices(<ThisDevice />, services));
    expect(
      mounted.container.querySelector('a[href="/this-device/sound-timing"]')?.textContent,
    ).toBe("Sound timing test");
    expect(mounted.container.querySelector('a[href^="/lab"]')).toBeNull();
    expect(mounted.container.textContent).not.toContain("For testers");
  });
});
