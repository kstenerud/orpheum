// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { afterEach, expect, it } from "vitest";

import { NowPlayingPill } from "./now-playing-chips.tsx";
import { noteHostedElsewhere } from "./session-store.ts";
import { mount, servedBy, type Mounted } from "./test-dom.tsx";
import { withServices } from "./test-services.tsx";

// D867 §7: a host signed in on several devices has the session on one of them; every other shows
// the pill inactive, saying where it is, and pressing it opens the sheet that takes it over.

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
  noteHostedElsewhere(undefined);
});

/** The pill as drawn: its words and whether it is inactive or lit. */
async function pill(): Promise<{ words: string; isInactive: boolean; isLit: boolean }> {
  mounted = await mount(
    withServices(<NowPlayingPill isCompact={false} />, servedBy({}, [], "token")),
  );
  const chip = mounted.container.querySelector(".session-chip");
  return {
    words: chip?.textContent ?? "",
    isInactive: chip?.classList.contains("session-chip--inactive") === true,
    isLit: chip?.classList.contains("session-chip--lit") === true,
  };
}

it("is inactive, naming the device, while the person's session is on another of theirs", async () => {
  noteHostedElsewhere({ sessionId: 3, deviceName: "the Mac" });
  expect(await pill()).toEqual({
    words: "On This device · Together on the Mac",
    isInactive: true,
    isLit: false,
  });
});

it("is not inactive with no session elsewhere", async () => {
  expect(await pill()).toEqual({
    words: "On This device · Alone",
    isInactive: false,
    isLit: false,
  });
});
