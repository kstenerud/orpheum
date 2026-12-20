// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

/**
 * A card's "…" as D597 has it: opened by OK held on the card, or by the Menu key or Shift+F10, a
 * short OK still opening the card; drawn as a badge where a pointer or a finger presses and not
 * where a remote does; and "Hold OK for more" on a focused card the first few times on a device
 * with a remote.
 */

import "./i18n.ts";

import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { tabStorage } from "./browser-storage.ts";
import { cardHoldOpensAfterMs } from "./card-hold.ts";
import { cardMenuHintCountedKey, cardMenuHintTimes } from "./card-menu-hint.ts";
import { PosterCard } from "./poster-card.tsx";
import type { Services } from "./services.ts";
import { mount, type Mounted, keyEvent, type KeyEventInit } from "./test-dom.tsx";
import { withInputLayer } from "./test-input-layer.tsx";
import { testServices } from "./test-services.tsx";
import { isInArrowsOrder, tabOnlyAttribute } from "./focus-engine.ts";

/** A Fire TV's Silk, whose remote's arrows move focus. */
const fireTvSilk =
  "Mozilla/5.0 (Linux; Android 9; AFTSSS) AppleWebKit/537.36 (KHTML, like Gecko) Silk/138.19.9 like Chrome/138.0.7204.244 Safari/537.36";

/** One card of title 7, whose "…" holds Hide, told to chosen. */
async function aCard(services: Services, chosen: string[]): Promise<Mounted> {
  return await mount(
    withInputLayer(
      <ul>
        <PosterCard
          to={{ screen: "title", itemId: 7 }}
          posterSha256={undefined}
          art={<span />}
          name="Metropolis"
          more={{
            label: "More for Metropolis",
            actions: [{ key: "hide", label: "Hide", onChoose: () => chosen.push("hide") }],
          }}
        />
      </ul>,
      services,
    ),
  );
}

/** The card's link, given focus. */
function focusLink(container: HTMLElement): HTMLElement {
  const link = container.querySelector<HTMLElement>(".poster-card__link");
  if (link === null) {
    throw new Error("no card link");
  }
  act(() => {
    link.focus();
  });
  return link;
}

/** Sends a key's event at what has focus, as a keyboard's or a remote's reaches the page. */
function key(type: "keydown" | "keyup", init: KeyEventInit): void {
  act(() => {
    (document.activeElement ?? document.body).dispatchEvent(
      keyEvent(type, { ...init, bubbles: true, cancelable: true }),
    );
  });
}

/** OK (Enter) down, held ms on the test's clock, and let go. */
function holdOk(ms: number, repeats = 0): void {
  key("keydown", { key: "Enter", code: "Enter", keyCode: 13 });
  for (let each = 0; each < repeats; each += 1) {
    key("keydown", { key: "Enter", code: "Enter", keyCode: 13, repeat: true });
  }
  act(() => {
    vi.advanceTimersByTime(ms);
  });
  key("keyup", { key: "Enter", code: "Enter", keyCode: 13 });
}

/** Whether the card's "…" is open: its menu, with Hide. */
function isMenuOpen(): boolean {
  return [...document.querySelectorAll("dialog [role='button']")].some(
    (each) => each.textContent === "Hide",
  );
}

describe("a card's …", () => {
  let mounted: Mounted | undefined;
  afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    globalThis.localStorage.clear();
    globalThis.sessionStorage.clear();
  });

  it("opens at OK held, and the card is not opened, at the release nor by the hold's repeats (D597 §1)", async () => {
    const services = testServices(undefined, "/");
    const chosen: string[] = [];
    mounted = await aCard(services, chosen);
    focusLink(mounted.container);
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    holdOk(cardHoldOpensAfterMs + 100, 3);
    expect(isMenuOpen()).toBe(true);
    expect(services.navigation.route()).toEqual({ screen: "home" });
    expect(chosen).toEqual([]);
  });

  it("opens nothing at a short OK, which opens the card at its release as it always did", async () => {
    const services = testServices(undefined, "/");
    mounted = await aCard(services, []);
    focusLink(mounted.container);
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    key("keydown", { key: "Enter", code: "Enter", keyCode: 13 });
    expect(services.navigation.route()).toEqual({ screen: "home" });
    act(() => {
      vi.advanceTimersByTime(cardHoldOpensAfterMs - 350);
    });
    key("keyup", { key: "Enter", code: "Enter", keyCode: 13 });
    expect(services.navigation.route()).toEqual({ screen: "title", itemId: 7 });
    act(() => {
      vi.advanceTimersByTime(cardHoldOpensAfterMs);
    });
    expect(isMenuOpen()).toBe(false);
  });

  it.each([
    ["the Menu key", { key: "ContextMenu", code: "ContextMenu" }],
    ["Shift+F10", { key: "F10", code: "F10", shiftKey: true }],
  ])("opens at %s on the card, which is not opened", async (_name, init) => {
    const services = testServices(undefined, "/");
    mounted = await aCard(services, []);
    focusLink(mounted.container);
    key("keydown", init);
    expect(isMenuOpen()).toBe(true);
    expect(services.navigation.route()).toEqual({ screen: "home" });
  });

  // The audit of the forms' differences, P2: a right-click opened a file's row's menu and did
  // nothing on a card.
  it("opens at a mouse's right-click on the card, in place of the browser's menu, and the card is not opened; a finger's long press stays the browser's", async () => {
    const services = testServices(undefined, "/");
    mounted = await aCard(services, []);
    const link = mounted.container.querySelector<HTMLElement>(".poster-card__link");
    /** A press of button by pointerType on the card, then the menu it asks for: whether the page took it. */
    const pressedForAMenu = (pointerType: string, button: number): boolean => {
      const asked = new MouseEvent("contextmenu", { bubbles: true, cancelable: true, button });
      act(() => {
        link?.dispatchEvent(
          new PointerEvent("pointerdown", { bubbles: true, pointerType, button }),
        );
        link?.dispatchEvent(asked);
      });
      return asked.defaultPrevented;
    };
    expect(pressedForAMenu("touch", 0)).toBe(false);
    expect(isMenuOpen()).toBe(false);
    expect(pressedForAMenu("mouse", 2)).toBe(true);
    expect(isMenuOpen()).toBe(true);
    expect(services.navigation.route()).toEqual({ screen: "home" });
  });

  it("is a badge over the poster, a stop of its own, where a mouse or a finger presses (D597 §2–3)", async () => {
    mounted = await aCard(testServices(undefined, "/"), []);
    const more = mounted.container.querySelector(".poster-card__more");
    expect(more?.getAttribute("aria-label")).toBe("More for Metropolis");
    expect(more?.classList.contains("poster-card__more--undrawn")).toBe(false);
    expect(
      mounted.container.querySelector(".poster-card__link")?.hasAttribute("aria-haspopup"),
    ).toBe(false);
    mounted.unmount();
    // A finger's pointer, a phone's: a coarse one.
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: query === "(pointer: coarse)",
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
    mounted = await aCard(testServices(undefined, "/"), []);
    expect(
      mounted.container
        .querySelector(".poster-card__more")
        ?.classList.contains("poster-card__more--undrawn"),
    ).toBe(false);
  });

  it("is not drawn where a remote presses, and the card says it has a menu (D597 §2–3)", async () => {
    vi.spyOn(Navigator.prototype, "userAgent", "get").mockReturnValue(fireTvSilk);
    mounted = await aCard(testServices(undefined, "/"), []);
    const more = mounted.container.querySelector(".poster-card__more");
    expect(more?.classList.contains("poster-card__more--undrawn")).toBe(true);
    const link = mounted.container.querySelector(".poster-card__link");
    expect(link?.getAttribute("aria-haspopup")).toBe("dialog");
    expect(link?.getAttribute("aria-keyshortcuts")).toBe("ContextMenu Shift+F10");
  });
});

describe("Hold OK for more", () => {
  let mounted: Mounted | undefined;
  afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
    vi.useRealTimers();
    vi.restoreAllMocks();
    globalThis.localStorage.clear();
    globalThis.sessionStorage.clear();
  });

  /** Whether the hint shows. */
  function isHintShown(): boolean {
    return document.querySelector(".poster-card__hint")?.textContent === "Hold OK for more";
  }

  /** A new tab of the device: what the tab remembers is gone, what the device keeps stays. */
  function newTab(): void {
    tabStorage().removeItem(cardMenuHintCountedKey);
  }

  it(`shows on a focused card in the first ${String(cardMenuHintTimes)} tabs where a remote presses, then never (D597 §4)`, async () => {
    vi.spyOn(Navigator.prototype, "userAgent", "get").mockReturnValue(fireTvSilk);
    for (let time = 0; time < cardMenuHintTimes; time += 1) {
      newTab();
      mounted = await aCard(testServices(undefined, "/"), []);
      expect(isHintShown()).toBe(false);
      focusLink(mounted.container);
      expect(isHintShown()).toBe(true);
      mounted.unmount();
    }
    newTab();
    mounted = await aCard(testServices(undefined, "/"), []);
    focusLink(mounted.container);
    expect(isHintShown()).toBe(false);
  });

  it("never shows again once OK was held on a card (D597 §4)", async () => {
    vi.spyOn(Navigator.prototype, "userAgent", "get").mockReturnValue(fireTvSilk);
    mounted = await aCard(testServices(undefined, "/"), []);
    focusLink(mounted.container);
    expect(isHintShown()).toBe(true);
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    holdOk(cardHoldOpensAfterMs + 100);
    expect(isMenuOpen()).toBe(true);
    vi.useRealTimers();
    mounted.unmount();
    newTab();
    mounted = await aCard(testServices(undefined, "/"), []);
    focusLink(mounted.container);
    expect(isHintShown()).toBe(false);
  });

  it("goes as OK held opens the card's …, the hint's lesson learnt (D597 §4)", async () => {
    vi.spyOn(Navigator.prototype, "userAgent", "get").mockReturnValue(fireTvSilk);
    mounted = await aCard(testServices(undefined, "/"), []);
    focusLink(mounted.container);
    expect(isHintShown()).toBe(true);
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    holdOk(cardHoldOpensAfterMs + 100);
    expect(isMenuOpen()).toBe(true);
    expect(isHintShown()).toBe(false);
  });

  it("is not shown where a mouse presses", async () => {
    mounted = await aCard(testServices(undefined, "/"), []);
    focusLink(mounted.container);
    expect(isHintShown()).toBe(false);
  });
});

describe("a place Tab alone reaches", () => {
  it("keeps its own control out of the arrows' order, and not what that control opens", () => {
    const place = document.createElement("span");
    place.setAttribute(tabOnlyAttribute, "");
    const opener = document.createElement("button");
    const list = document.createElement("div");
    const option = document.createElement("button");
    list.append(option);
    place.append(opener, list);
    document.body.append(place);
    try {
      expect(isInArrowsOrder(opener)).toBe(false);
      expect(opener.tabIndex).toBe(0);
      expect(isInArrowsOrder(option)).toBe(true);
    } finally {
      place.remove();
    }
  });
});
