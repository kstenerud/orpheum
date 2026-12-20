// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

/**
 * The "Hold OK for more" hint as its hook has it (useCardMenu), apart from what a card's "…" opens:
 * what it shows as storage changes while the card keeps focus.
 */

import { act, type JSX } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { cardHoldOpensAfterMs } from "./card-hold.ts";
import { useCardMenu, useCardPlace } from "./card-menu-hint.ts";
import { mount, type Mounted, keyEvent, type KeyEventInit } from "./test-dom.tsx";
import { withInputLayer } from "./test-input-layer.tsx";
import { testServices } from "./test-services.tsx";

/** A Fire TV's Silk, whose remote's arrows move focus. */
const fireTvSilk =
  "Mozilla/5.0 (Linux; Android 9; AFTSSS) AppleWebKit/537.36 (KHTML, like Gecko) Silk/138.19.9 like Chrome/138.0.7204.244 Safari/537.36";

/** A card with a "…" that opens nothing, so focus stays on its link through a hold. */
function Card(): JSX.Element {
  const { cardRef, placeRef } = useCardPlace(undefined);
  const menu = useCardMenu(cardRef, true);
  return (
    <ul>
      <li ref={placeRef}>
        <a className="poster-card__link" href="/titles/7" {...menu.linkSays}>
          Metropolis
        </a>
        <button type="button" className={menu.moreClass}>
          …
        </button>
        {menu.isHintShown ? <p className="hint">Hold OK for more</p> : null}
      </li>
    </ul>
  );
}

/** Sends a key's event at what has focus, as a remote's reaches the page. */
function key(type: "keydown" | "keyup", init: KeyEventInit): void {
  act(() => {
    (document.activeElement ?? document.body).dispatchEvent(
      keyEvent(type, { ...init, bubbles: true, cancelable: true }),
    );
  });
}

describe("the hint on a focused card (D597 §4)", () => {
  let mounted: Mounted | undefined;
  afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
    vi.useRealTimers();
    vi.restoreAllMocks();
    globalThis.localStorage.clear();
    globalThis.sessionStorage.clear();
  });

  it("goes as OK is held on the card, which keeps focus", async () => {
    vi.spyOn(Navigator.prototype, "userAgent", "get").mockReturnValue(fireTvSilk);
    mounted = await mount(withInputLayer(<Card />, testServices(undefined, "/")));
    const link = mounted.container.querySelector<HTMLElement>(".poster-card__link");
    act(() => {
      link?.focus();
    });
    expect(mounted.container.querySelector(".hint")).not.toBeNull();
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    key("keydown", { key: "Enter", code: "Enter", keyCode: 13 });
    act(() => {
      vi.advanceTimersByTime(cardHoldOpensAfterMs + 100);
    });
    key("keyup", { key: "Enter", code: "Enter", keyCode: 13 });
    expect(document.activeElement).toBe(link);
    expect(mounted.container.querySelector(".hint")).toBeNull();
  });
});
