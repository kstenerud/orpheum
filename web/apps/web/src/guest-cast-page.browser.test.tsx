// SPDX-License-Identifier: MPL-2.0

// A Watch Together guest's cast page as a real browser lays it out (D797 §1): a signed-in guest's
// over the window, as every cast's is, the page under it still; a guest by link's in their page,
// under their own top bar, which holds Cast and Stop casting (D518), and the page scrolling on to
// their panel below it.

import "./tokens.css";
import "./base.css";
import "./play-castee.css";
import "./i18n.ts";

import type { JSX } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { page } from "vitest/browser";

import { GuestsCastPage } from "./guest-cast-page.tsx";
import { mount, type Mounted } from "./test-dom.tsx";
import { testServices, withServices } from "./test-services.tsx";

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
});

/** The guest's page: their top bar, the cast page, and their panel under it. */
function GuestsPage(props: { readonly isInPage: boolean }): JSX.Element {
  return (
    <div>
      <header className="guest-top" style={{ blockSize: "56px" }}>
        <button type="button">Stop casting</button>
      </header>
      <GuestsCastPage
        snapshot={undefined}
        connection={undefined}
        keepRange={() => Promise.resolve()}
        castingTo="Lounge TV"
        isInPage={props.isInPage}
        ending={undefined}
      />
      <aside style={{ blockSize: "400px" }}>The guest&apos;s panel</aside>
    </div>
  );
}

/** Draws the guest's page at a phone upright. */
async function drawn(isInPage: boolean): Promise<void> {
  await page.viewport(390, 844);
  mounted = await mount(withServices(<GuestsPage isInPage={isInPage} />, testServices()));
}

/** What a press at the middle of the top bar's Stop casting lands on. */
function underStopCasting(): Element | null {
  const stop = document.querySelector<HTMLElement>(".guest-top button");
  const box = stop?.getBoundingClientRect();
  if (box === undefined) {
    return null;
  }
  return document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
}

describe("a guest's cast page in their page", () => {
  it("leaves a guest by link's top bar to take a press, and their page to scroll on to their panel", async () => {
    await drawn(true);
    expect(underStopCasting()?.textContent).toBe("Stop casting");
    expect(getComputedStyle(document.documentElement).overflow).not.toBe("hidden");
    const section = document.querySelector<HTMLElement>(".castee-play");
    expect(section?.getBoundingClientRect().top).toBeGreaterThanOrEqual(56);
  });

  it("stands over the window for a signed-in guest, the page under it still", async () => {
    await drawn(false);
    expect(underStopCasting()?.closest(".castee-play")).not.toBeNull();
    expect(getComputedStyle(document.documentElement).overflow).toBe("hidden");
  });
});
