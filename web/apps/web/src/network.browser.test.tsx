// SPDX-License-Identifier: MPL-2.0

/**
 * The Network page as a real browser lays it out on a phone: its keys' fingerprints, each one word with
 * no place to break, break inside the word rather than widen the page past the screen, which then
 * scrolled sideways (the lead's walk, 2026-12-04: 488 px wide at 400; network-page-sideways-scroll
 * research, 2026-12-07; the owner, 2026-12-07: the rule goes on the whole app).
 */

// Every page's ground, as the client's entry lays it (client-main.tsx): its tokens and base rules.
import "./tokens.css";
import "./base.css";
import "./i18n.ts";

import { afterEach, describe, expect, it } from "vitest";
import { page } from "vitest/browser";

import { Network } from "./network.tsx";
import { mount, servedBy, settleUntil, type Mounted } from "./test-dom.tsx";
import { networkPageReads } from "./test-fixtures.ts";
import { withServices } from "./test-services.tsx";

/** A phone's width, the one the walk found the page wider than. */
const phoneWidthPx = 400;

/** A key's fingerprint as ssh-keygen -l shows one: SHA256: and 43 base64 characters, one word. */
const sha256Fingerprint = `SHA256:${"Ab3dEf6hIj9kLm2nOp5qRs8tUv1wXy4z".repeat(2).slice(0, 43)}`;

/** A server linked to a discovery, its identity and keys shown for the admin to compare. */
const linked = {
  issuer: "https://discovery.example",
  rootKeys: [`primary ${sha256Fingerprint}`, `backup ${sha256Fingerprint}`],
  rootVersion: 1,
  isSuggested: false,
  identity: `od1-${"abcdefghijklmnopqrstuvwxyz".repeat(2)}`,
  coreId: "k7xq2",
  state: "linked",
  documentAtMs: 0,
  fingerprint: "ABCD EFGH JKMN PQRS TVWX YZ23 4567 89AB CDEF GHJK MNPQ RSTV WXYZ",
  clientOrigin: "https://k7xq2.discovery.example",
  published: [],
  probe: [],
  claimExpiresAtMs: 0,
  removedAtMs: 0,
  lastHeartbeatAtMs: 0,
  deadEndsLastWeek: 0,
  portMapping: { isWanted: false, checkedAtMs: 0, mappings: [], problems: [] },
};

/** The household's own relay, paired, its key's fingerprint shown. */
const paired = {
  isPaired: true,
  address: "203.0.113.9:443",
  fingerprint: sha256Fingerprint,
  pairedAtMs: Date.UTC(2026, 11, 1, 20, 0),
  test: "passed",
  testedAtMs: Date.UTC(2026, 11, 1, 20, 1),
  isHandedOut: true,
};

describe("the Network page at a phone's width", () => {
  let mounted: Mounted | undefined;
  afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
  });

  it("is no wider than the screen, its fingerprints broken inside the word", async () => {
    await page.viewport(phoneWidthPx, 800);
    mounted = await mount(
      withServices(
        <Network />,
        servedBy({
          "GET /system/discovery": [200, linked],
          "GET /system/own-relay": [200, paired],
          ...networkPageReads,
        }),
      ),
    );
    const shown = mounted;
    await settleUntil(
      () =>
        shown.container.textContent.includes("Its key's fingerprint is") &&
        shown.container.textContent.includes("Trusted by the discovery's keys"),
    );
    // The keys are Connection details (D834 §5): opened, as an admin comparing them opens them.
    for (const fold of shown.container.querySelectorAll("details")) {
      fold.open = true;
    }
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(phoneWidthPx);
  });

  // The rule is the whole app's (base.css), not this page's: any page's unbreakable word breaks.
  it("breaks an unbreakable word of any page inside itself", async () => {
    await page.viewport(phoneWidthPx, 800);
    mounted = await mount(<p>{"FolderWithNoPlaceToBreak".repeat(8)}</p>);
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(phoneWidthPx);
  });
});
