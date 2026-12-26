// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { afterEach, expect, it } from "vitest";

import { NowPlayingPill } from "./now-playing-chips.tsx";
import { noteHostedElsewhere } from "./session-store.ts";
import { mount, servedBy, type Mounted } from "./test-dom.tsx";
import { withServices } from "./test-services.tsx";

// D867 §14: a host's other device looks as it would with no session. The pill names no device and
// is drawn as any other with none; only a Watch Together press there says where the session is.

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
  noteHostedElsewhere(undefined);
});

/** The pill as drawn: its words, its classes and whether it is lit. */
async function pill(): Promise<{ words: string; classes: string; isLit: boolean }> {
  mounted = await mount(
    withServices(<NowPlayingPill isCompact={false} />, servedBy({}, [], "token")),
  );
  const chip = mounted.container.querySelector(".session-chip");
  return {
    words: chip?.textContent ?? "",
    classes: chip?.className ?? "",
    isLit: chip?.classList.contains("session-chip--lit") === true,
  };
}

it("reads as with no session while the person's session is on another of their devices", async () => {
  const none = await pill();
  mounted?.unmount();
  noteHostedElsewhere({ sessionId: 3, deviceName: "the Mac" });
  const elsewhere = await pill();
  expect(elsewhere).toEqual(none);
  expect(elsewhere).toEqual({
    words: "On This device · Alone",
    classes: "session-chip",
    isLit: false,
  });
});

it("reads as with no session on the device the session was taken from", async () => {
  noteHostedElsewhere({ sessionId: 3, deviceName: "the Mac", isTakenFrom: true });
  expect((await pill()).words).toBe("On This device · Alone");
});
