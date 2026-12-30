// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import type { JSX } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { DebugToolsContext } from "./debug-tools-hooks.ts";
import { Banners } from "./banner.tsx";
import { useLinkCapNotice } from "./link-debug-tools-hooks.ts";
import { LinkDebug } from "./link-debug.ts";
import { PlayerDebugTools } from "./player-menus.tsx";
import { debugPanelIf, buttonWithText, chooseIn, click, mount, type Mounted } from "./test-dom.tsx";
import { testServices, withServices } from "./test-services.tsx";

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
});

/** A tab's debug link keeping nothing, on the page's own clock. */
function aLinkDebug(): LinkDebug {
  return new LinkDebug(undefined, {
    nowMs: () => Date.now(),
    setTimeout: (run, ms) => setTimeout(run, ms),
    clearTimeout: (timer) => {
      clearTimeout(timer);
    },
  });
}

/** The cap's note as the shell draws it, a warning Banner (D538 §1). */
function LinkCapBadge(): JSX.Element {
  const notice = useLinkCapNotice();
  return <Banners notices={notice === undefined ? [] : [notice]} />;
}

/**
 * The player's debug tools, the debug link's among them, and the shell's badge, shown to a person who
 * shows debug tools or not: the tools in the Debug drawer (R72), the badge on the page.
 */
async function shown(linkDebug: LinkDebug, isShown: boolean): Promise<Mounted> {
  mounted = await mount(
    withServices(
      <DebugToolsContext value={debugPanelIf(isShown)}>
        <LinkCapBadge />
        <PlayerDebugTools />
      </DebugToolsContext>,
      { ...testServices("token"), linkDebug },
    ),
  );
  return mounted;
}

// Chrome's DevTools throttling never reached the WebRTC carrier (VQ128's run).
describe("the debug link's tools (D380)", () => {
  it("cap the tab's download rate and drop its connection, for a person who shows debug tools", async () => {
    const linkDebug = aLinkDebug();
    const dropFor = vi.spyOn(linkDebug, "dropFor");
    await shown(linkDebug, true);
    const page = document.body;
    expect(page.textContent).not.toContain("throttled");
    await chooseIn(page, "Cap this tab's download rate", "1 Mb/s");
    expect(linkDebug.capKbps()).toBe(1000);
    // The page says so the whole time a cap is on (D380 §4).
    expect(page.textContent).toContain("For testers: throttled to 1 Mb/s.");
    await click(buttonWithText(page, "Drop the connection for 30 s"));
    expect(dropFor).toHaveBeenCalledWith(30_000);
    expect(page.textContent).toContain("Connection dropped for testing: back in 30 s");
    await chooseIn(page, "Cap this tab's download rate", "No cap");
    expect(linkDebug.capKbps()).toBeUndefined();
    expect(page.textContent).not.toContain("throttled");
  });

  it("are hidden from a person who does not show debug tools, though a cap they left on is still said", async () => {
    const linkDebug = aLinkDebug();
    linkDebug.setCap(500);
    const page = (await shown(linkDebug, false)).container;
    expect(document.querySelector(".play__link-debug")).toBeNull();
    expect(page.textContent).toBe("For testers: throttled to 0.5 Mb/s.");
  });
});
