// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { sendFailuresTo } from "@orpheum/sdk/problem";
import { act, type ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { DropDown } from "./drop-down.tsx";
import { ListEntry, ListOption, ListSubmenu } from "./list-box.tsx";
import { createNavigation } from "./navigation.ts";
import { buttonNamed, click, fire, mount, keyEvent } from "./test-dom.tsx";
import { withInputLayer } from "./test-input-layer.tsx";
import { fakePlace, testServices } from "./test-services.tsx";

/** A drop-down of two places, around which tree is drawn. */
function twoPlaces(around: (tree: ReactNode) => ReactNode): ReactNode {
  return around(
    <DropDown label="Which" opener="Open" openerClassName="opener" openerNaming={{}}>
      <li>
        <button type="button">one</button>
      </li>
      <li aria-current="page">
        <button type="button">two</button>
      </li>
    </DropDown>,
  );
}

/** A menu of two pages, which opens from its top, as a page's does. */
function aMenu(): ReactNode {
  return (
    <DropDown label="More" opener="More" openerClassName="opener" openerNaming={{}} isFromItsTop>
      <ListOption to={{ screen: "about" }}>About</ListOption>
      <ListOption to={{ screen: "this-device" }}>This device</ListOption>
    </DropDown>
  );
}

/** Presses Left where focus is, and lets the drop-down's check of it run. */
async function pressLeft(): Promise<void> {
  await fire(
    document.activeElement,
    keyEvent("keydown", { key: "ArrowLeft", code: "ArrowLeft", bubbles: true }),
  );
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

describe("a drop-down", () => {
  afterEach(() => {
    sendFailuresTo(() => undefined);
    vi.restoreAllMocks();
  });

  it("opens on its current place", async () => {
    const mounted = await mount(twoPlaces((tree) => withInputLayer(tree)));
    await fire(
      mounted.container.querySelector(".opener"),
      new MouseEvent("click", { bubbles: true }),
    );
    expect(document.activeElement?.textContent).toBe("two");
    mounted.unmount();
  });

  // The owner's Fire TV, 2026-10-28: Left and Right left the list open, focus on a place.
  it("tells the core's log of a Left that left it open: the key, who took it, and where focus was", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const sent: string[] = [];
    sendFailuresTo((text) => sent.push(text));
    // No input layer: nothing turns the key into a command, so nothing closes the list.
    const mounted = await mount(twoPlaces((tree) => tree));
    await fire(
      mounted.container.querySelector(".opener"),
      new MouseEvent("click", { bubbles: true }),
    );
    await pressLeft();
    expect(mounted.container.querySelector("dialog")).not.toBeNull();
    expect(sent).toEqual([
      "Error: a drop-down stayed open at left: key ArrowLeft, keyCode 0, code ArrowLeft, taken before the app false, taken after false, focus on button in the list",
    ]);
    mounted.unmount();
  });

  it("tells nothing of a Left that closed it", async () => {
    const sent: string[] = [];
    sendFailuresTo((text) => sent.push(text));
    const mounted = await mount(twoPlaces((tree) => withInputLayer(tree)));
    await fire(
      mounted.container.querySelector(".opener"),
      new MouseEvent("click", { bubbles: true }),
    );
    await pressLeft();
    expect(mounted.container.querySelector("dialog")).toBeNull();
    expect(sent).toEqual([]);
    mounted.unmount();
  });

  it("tells nothing of a Left that returned from a submenu, the list open (D490)", async () => {
    const sent: string[] = [];
    sendFailuresTo((text) => sent.push(text));
    const mounted = await mount(
      withInputLayer(
        <DropDown
          label="Which"
          opener="Open"
          openerClassName="opener"
          openerNaming={{}}
          isFromItsTop
        >
          <ListSubmenu name="Kind" value="One">
            <ListOption isCurrent onChoose={() => undefined}>
              One
            </ListOption>
          </ListSubmenu>
        </DropDown>,
      ),
    );
    await fire(
      mounted.container.querySelector(".opener"),
      new MouseEvent("click", { bubbles: true }),
    );
    await fire(
      mounted.container.querySelector(".list-box__submenu-entry"),
      new MouseEvent("click", { bubbles: true }),
    );
    expect(document.activeElement?.textContent).toBe("One");
    await pressLeft();
    expect(mounted.container.querySelector("dialog")).not.toBeNull();
    expect(document.activeElement?.textContent).toBe("Kind: One›");
    expect(sent).toEqual([]);
    mounted.unmount();
  });

  it("tells each opening and closing, and closes as full screen changes (D407 §8)", async () => {
    const told: boolean[] = [];
    const mounted = await mount(
      withInputLayer(
        <DropDown
          label="Which"
          opener="Open"
          openerClassName="opener"
          openerNaming={{}}
          onOpenChange={(isOpen) => told.push(isOpen)}
        >
          <li>
            <button type="button">one</button>
          </li>
        </DropDown>,
      ),
    );
    const opener = mounted.container.querySelector(".opener");
    await fire(opener, new MouseEvent("click", { bubbles: true }));
    expect(mounted.container.querySelector("dialog")).not.toBeNull();
    act(() => {
      document.dispatchEvent(new Event("fullscreenchange"));
    });
    expect(mounted.container.querySelector("dialog")).toBeNull();
    expect(told).toEqual([true, false]);
    mounted.unmount();
  });

  it("stays open at a press of a place marked to keep it open, a stepper's", async () => {
    const mounted = await mount(
      withInputLayer(
        <DropDown label="Which" opener="Open" openerClassName="opener" openerNaming={{}}>
          <ListEntry isKeptOpen>
            <button type="button">later</button>
          </ListEntry>
          <li>
            <button type="button">done</button>
          </li>
        </DropDown>,
      ),
    );
    await fire(
      mounted.container.querySelector(".opener"),
      new MouseEvent("click", { bubbles: true }),
    );
    const buttonNamed = (name: string): Element | undefined =>
      [...mounted.container.querySelectorAll("dialog button")].find(
        (button) => button.textContent === name,
      );
    await fire(buttonNamed("later"), new MouseEvent("click", { bubbles: true }));
    expect(mounted.container.querySelector("dialog")).not.toBeNull();
    await fire(buttonNamed("done"), new MouseEvent("click", { bubbles: true }));
    expect(mounted.container.querySelector("dialog")).toBeNull();
    mounted.unmount();
  });

  it("closes when one of its places is chosen, on a press outside it, and on Escape, drawing no Close", async () => {
    const services = testServices("token", "/browse?library=1");
    const mounted = await mount(withInputLayer(aMenu(), services));
    const button = mounted.container.querySelector<HTMLElement>(".opener");
    const list = (): HTMLDialogElement | null => mounted.container.querySelector("dialog");
    await click(button);
    expect(button?.getAttribute("aria-expanded")).toBe("true");
    await click(list()?.querySelector('a[href="/about"]'));
    expect(list()).toBeNull();
    expect(services.navigation.route()).toEqual({ screen: "about" });
    // A press outside it lands on its backdrop, the page behind being the browser's inert.
    await click(button);
    await fire(list(), new MouseEvent("click", { bubbles: true, clientX: 500, clientY: 500 }));
    expect(list()).toBeNull();
    expect(services.navigation.route()).toEqual({ screen: "about" });
    await click(button);
    // A pop-up, not a dialog: no Close (D408 §2).
    expect(buttonNamed(mounted.container, "Close")).toBeUndefined();
    // Escape, which the browser tells a modal dialog as its cancel.
    await fire(list(), new Event("cancel", { cancelable: true }));
    expect(list()).toBeNull();
    expect(services.navigation.route()).toEqual({ screen: "about" });
    mounted.unmount();
  });

  it("closes on a remote's Back, its button keeping focus, before Back goes anywhere", async () => {
    const services = testServices("token", "/browse?library=1");
    services.navigation.go({ screen: "about" });
    const mounted = await mount(withInputLayer(aMenu(), services));
    const button = mounted.container.querySelector<HTMLElement>(".opener");
    act(() => {
      button?.focus();
    });
    await click(button);
    const place = mounted.container.querySelector<HTMLElement>("dialog .list-box__option");
    act(() => {
      place?.focus();
    });
    await fire(
      place,
      keyEvent("keydown", {
        key: "Unidentified",
        keyCode: 461,
        bubbles: true,
        cancelable: true,
      }),
    );
    expect(mounted.container.querySelector("dialog")).toBeNull();
    expect(document.activeElement).toBe(button);
    expect(services.navigation.route()).toEqual({ screen: "about" });
    mounted.unmount();
  });

  // The owner's Fire TV, 2026-10-28: Silk's Back is the history's, never a key; "with the chooser
  // widget I can only exit without choosing by pressing the back button, which actually brings me
  // back a page."
  it("closes on the browser's own Back, a step of the history, and the page stays", async () => {
    const place = fakePlace("/browse?library=1");
    const navigation = createNavigation(place, false);
    navigation.go({ screen: "about" });
    const mounted = await mount(withInputLayer(aMenu(), { ...testServices("token"), navigation }));
    await click(mounted.container.querySelector(".opener"));
    expect(mounted.container.querySelector("dialog")).not.toBeNull();
    await act(async () => {
      place.history.back();
      await Promise.resolve();
    });
    expect(mounted.container.querySelector("dialog")).toBeNull();
    expect(navigation.route()).toEqual({ screen: "about" });
    expect(navigation.behind()).toEqual([{ screen: "browse", library: 1 }]);
    // The next Back leaves the page, as it would have with the menu never opened.
    await act(async () => {
      place.history.back();
      await Promise.resolve();
    });
    expect(navigation.route()).toEqual({ screen: "browse", library: 1 });
    mounted.unmount();
  });

  // The owner, 2026-10-28: "moving left/right while in a chooser or menu closes it".
  it("closes on Left or Right, focus back on its button", async () => {
    const mounted = await mount(withInputLayer(aMenu()));
    const button = mounted.container.querySelector<HTMLElement>(".opener");
    for (const key of ["ArrowLeft", "ArrowRight"]) {
      act(() => {
        button?.focus();
      });
      await click(button);
      const first = mounted.container.querySelector<HTMLElement>("dialog .list-box__option");
      act(() => {
        first?.focus();
      });
      const arrow = keyEvent("keydown", { key, bubbles: true, cancelable: true });
      await fire(first, arrow);
      expect(mounted.container.querySelector("dialog"), key).toBeNull();
      expect(arrow.defaultPrevented, key).toBe(true);
      expect(document.activeElement, key).toBe(button);
    }
    mounted.unmount();
  });
});
