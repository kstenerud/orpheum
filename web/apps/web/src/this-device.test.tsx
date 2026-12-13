// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { afterEach, describe, expect, it, vi } from "vitest";

import { chooseOk, chosenOkButton, okChoiceKey } from "./controller-choice.ts";
import { chooseMagnification, magnificationKey } from "./magnification.ts";
import {
  buttonNamed,
  buttonWithText,
  click,
  enter,
  fire,
  mount,
  servedBy,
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

/** Who is signed in, the device's own subtitle style as given (D658 §2), none where undefined. */
function signedIn(subtitleStyle?: "automatic" | "simple" | "full"): Me {
  return {
    id: 1,
    name: "owner",
    role: "user",
    isAdmin: false,
    canManageAccount: true,
    canHostWatchTogether: false,
    canLinkTrakt: false,
    hasNoLibrary: false,
    showsDebugTools: false,
    preferences: {
      isDialogueBoostOn: false,
      isLevellingOn: true,
      isAutoplayOn: true,
      soundRange: "full",
      leftOutLibraryIds: [],
      leftOutOfHomeLibraryIds: [],
      ...(subtitleStyle === undefined ? {} : { subtitleStyle }),
    },
  };
}

/** The page reads who is signed in, for the device's subtitle style. */
const me = { "GET /me": [200, signedIn()] } as const;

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

  it("keeps which face button of a controller is OK in the browser, automatic until chosen", async () => {
    chooseOk("automatic");
    const services = servedBy({ ...me, "GET /me/devices": [200, { devices: [laptop] }] });
    services.session.signIn("token");
    mounted = await mount(withServices(<ThisDevice />, services));
    const choice = (value: string): HTMLInputElement | null =>
      mounted?.container.querySelector<HTMLInputElement>(`input[value="${value}"]`) ?? null;
    expect(choice("automatic")?.checked).toBe(true);
    expect(mounted.container.textContent).toContain("The right button");
    await click(choice("right"));
    expect(choice("right")?.checked).toBe(true);
    expect(localStorage.getItem(okChoiceKey)).toBe("right");
    expect(chosenOkButton()).toBe("right");
    await click(choice("automatic"));
    expect(localStorage.getItem(okChoiceKey)).toBeNull();
    expect(chosenOkButton()).toBeUndefined();
  });

  it("draws the whole page at the magnification chosen at once, automatic's shown until chosen (the owner, 2026-12-12)", async () => {
    chooseMagnification("automatic");
    const services = servedBy({ ...me, "GET /me/devices": [200, { devices: [laptop] }] });
    services.session.signIn("token");
    mounted = await mount(withServices(<ThisDevice />, services));
    const { container } = mounted;
    const field = (): string | undefined =>
      container.querySelector<HTMLInputElement>(".stepper input")?.value;
    expect(container.textContent).toContain("Magnification");
    expect(field()).toBe("100");
    expect(container.textContent).toContain("100%, this device's own");
    await click(buttonNamed(container, "5% smaller"));
    await click(buttonNamed(container, "5% smaller"));
    expect(document.documentElement.style.getPropertyValue("--poster-magnification")).toBe("0.9");
    expect(localStorage.getItem(magnificationKey)).toBe("90");
    expect(field()).toBe("90");
    await click(buttonWithText(container, "Default"));
    expect(document.documentElement.style.getPropertyValue("--poster-magnification")).toBe("1");
    expect(localStorage.getItem(magnificationKey)).toBeNull();
    expect(field()).toBe("100");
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

  // The sound timing test sets this device's sound offset, so it is a page of this one's (the owner,
  // 2026-11-06), for everyone now the device lab is gone (D555 §12; the owner, 2026-11-25).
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
