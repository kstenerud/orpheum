// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

/**
 * Inviting someone in one step (D740's slice 5): with no session on, Invite someone in the session
 * sheet's Watching with opens the invite, whose Make link starts the session and makes the link; the
 * link shown to pass on.
 */

import type { JSX } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { timeText } from "./date-time-text.ts";
import { i18n } from "./i18n.ts";
import { SessionSheet } from "./session-sheet.tsx";
import {
  buttonWithText,
  click,
  enter,
  mount,
  refusal,
  servedBy,
  submit,
  type Heard,
} from "./test-dom.tsx";
import { atPhoneWidth } from "./test-phone-width.ts";
import { withServices } from "./test-services.tsx";
import { askedOfWatchingWith, theSheetsDevices } from "./test-together.ts";

/** The session sheet open at Watching with, Watch Together's one place (D752 §4). */
function WatchTogether(props: { readonly onClose: () => void }): JSX.Element {
  return <SessionSheet section="watchingWith" onClose={props.onClose} />;
}

/** The sheet at Watching with, its invite opened by Invite someone, with no session on. */
async function invite(
  services: ReturnType<typeof servedBy>,
  onClose: () => void = () => undefined,
): Promise<Awaited<ReturnType<typeof mount>>> {
  const mounted = await mount(withServices(<WatchTogether onClose={onClose} />, services));
  await click(buttonWithText(document.body, "Invite someone"));
  return mounted;
}

const karl = { id: 1, name: "Karl", isHost: true };
/** When a link made stops admitting anyone, in Unix milliseconds (D346). */
const expiresAt = Date.UTC(2026, 11, 17, 20, 30);

beforeEach(() => {
  window.sessionStorage.clear();
});

/** This tab hosting session 3. */
function hostSession(): void {
  window.sessionStorage.setItem(
    "orpheum.together.host",
    JSON.stringify({ sessionId: 3, credential: "host-credential" }),
  );
}

describe("inviting someone to watch together (D740's slice 5)", () => {
  it("opens the invite with no session on, and Make link starts the session and makes the link in one step (D740's slice 5)", async () => {
    const heard: Heard[] = [];
    let closed = 0;
    const services = servedBy(
      {
        ...theSheetsDevices,
        "POST /together": [
          200,
          {
            sessionId: 3,
            membershipCredential: "host-credential",
            isNew: true,
            details: { sessionId: 3, links: [], members: [karl] },
          },
        ],
        "GET /together/3": [
          200,
          {
            sessionId: 3,
            links: [{ id: 4, hostNote: "Grandma" }],
            members: [karl],
          },
        ],
        "POST /together/3/links": [
          201,
          { linkId: 4, secret: "defghjkmnpqrstvwxyz0123456789", expiresAtMs: expiresAt },
        ],
      },
      heard,
      "token",
    );
    const mounted = await invite(services, () => {
      closed += 1;
    });
    expect(document.querySelector(".watch-together__invite > h3")?.textContent).toBe(
      "Invite someone to watch with you",
    );
    // Under the buttons it speaks of, as the boards' FlowInvite places it.
    expect(document.querySelector(".watch-together__invite > .cluster + p")?.textContent).toBe(
      "Your session starts when you make the link. Cancel leaves Watch together off.",
    );
    // Nothing is started by opening it: Cancel leaves Watch Together off.
    expect(askedOfWatchingWith(heard)).toEqual([]);
    expect(window.sessionStorage.getItem("orpheum.together.host")).toBeNull();
    await enter(document.querySelector(".watch-together__invite input"), "Grandma");
    await submit(document.querySelector(".watch-together__invite form"));
    expect(askedOfWatchingWith(heard)).toEqual(["POST /together", "POST /together/3/links"]);
    // A link gives no control (R24, D752 §7): only who it is for.
    expect(heard.find((each) => each.methodAndPath === "POST /together/3/links")?.body).toEqual({
      hostNote: "Grandma",
    });
    expect(window.sessionStorage.getItem("orpheum.together.host")).toContain("host-credential");
    // The link to pass on replaces the invite: its QR code, Copy link, and the text folded away.
    expect(document.querySelector(".watch-together__invite > h3")?.textContent).toBe(
      "The link for Grandma",
    );
    expect(document.querySelector('img[alt="QR code for Grandma\'s link"]')).not.toBeNull();
    expect(buttonWithText(document.body, "Copy link")).toBeDefined();
    const folded = document.querySelector("details:has(.watch-together__url)");
    expect(folded?.hasAttribute("open")).toBe(false);
    expect(folded?.querySelector("summary")?.textContent).toBe("Show the link");
    expect(folded?.querySelector("output")?.textContent).toBe(
      "http://orpheum.test/t#defghjkmnpqrstvwxyz0123456789",
    );
    // It says until when it admits Grandma: an hour from its making, by the server's setting (D346).
    expect(document.body.textContent).toContain(
      `It works once, for Grandma, until ${timeText(expiresAt, i18n.language)}.`,
    );
    // Done brings Watching with back, the session's controls in it, the sheet open: the session
    // stays on, nothing more asked of it than the controls' reading of its details (the owner,
    // 2026-12-17; D752 §4).
    await click(buttonWithText(document.body, "Done"));
    expect(document.querySelector(".watch-together__invite")).toBeNull();
    expect(buttonWithText(document.body, "End session for everyone")).toBeDefined();
    expect(closed).toBe(0);
    expect(askedOfWatchingWith(heard)).toEqual([
      "POST /together",
      "POST /together/3/links",
      "GET /together/3",
    ]);
    expect(window.sessionStorage.getItem("orpheum.together.host")).toContain("host-credential");
    mounted.unmount();
  });

  it("leaves Watch Together off when the invite is cancelled (D740's slice 5)", async () => {
    const heard: Heard[] = [];
    let closed = 0;
    const services = servedBy({ ...theSheetsDevices }, heard, "token");
    const mounted = await invite(services, () => {
      closed += 1;
    });
    await click(buttonWithText(document.body, "Cancel"));
    // Back to Watching with, Invite someone in it, the sheet open and nothing started.
    expect(document.querySelector(".watch-together__invite")).toBeNull();
    expect(buttonWithText(document.body, "Invite someone")).toBeDefined();
    expect(closed).toBe(0);
    expect(askedOfWatchingWith(heard)).toEqual([]);
    mounted.unmount();
  });

  it("goes back to the invite from a link by Invite someone else, the next link in the same session", async () => {
    const heard: Heard[] = [];
    const services = servedBy(
      {
        ...theSheetsDevices,
        "POST /together": [
          200,
          {
            sessionId: 3,
            membershipCredential: "host-credential",
            isNew: true,
            details: { sessionId: 3, links: [], members: [karl] },
          },
        ],
        "POST /together/3/links": [
          [201, { linkId: 4, secret: "defghjkmnpqrstvwxyz0123456789" }],
          [201, { linkId: 5, secret: "an0ther" }],
        ],
      },
      heard,
      "token",
    );
    const mounted = await invite(services);
    await enter(document.querySelector(".watch-together__invite input"), "Grandma");
    await submit(document.querySelector(".watch-together__invite form"));
    await click(buttonWithText(document.body, "Invite someone else"));
    expect(document.querySelector(".watch-together__invite > h3")?.textContent).toBe(
      "Invite someone to watch with you",
    );
    // The session is on now: the invite no longer says making the link starts it.
    expect(document.body.textContent).not.toContain("Your session starts when you make the link.");
    const note = document.querySelector<HTMLInputElement>(".watch-together__invite input");
    expect(note?.value).toBe("");
    await enter(note, "a cousin");
    await submit(document.querySelector(".watch-together__invite form"));
    expect(askedOfWatchingWith(heard)).toEqual([
      "POST /together",
      "POST /together/3/links",
      "POST /together/3/links",
    ]);
    expect(document.querySelector(".watch-together__invite > h3")?.textContent).toBe(
      "The link for a cousin",
    );
    mounted.unmount();
  });

  it("asks only who a link is for, giving no control: the host gives it once they are in (R24, D752 §7)", async () => {
    hostSession();
    const heard: Heard[] = [];
    const services = servedBy(
      {
        ...theSheetsDevices,
        "GET /together/3": [200, { sessionId: 3, links: [], members: [karl] }],
        "POST /together/3/links": [201, { linkId: 4, secret: "defghjkmnpqrstvwxyz0123456789" }],
      },
      heard,
      "token",
    );
    const mounted = await mount(
      withServices(<WatchTogether onClose={() => undefined} />, services),
    );
    await click(buttonWithText(mounted.container, "Invite someone"));
    await enter(document.querySelector(".watch-together__invite input"), "Grandma");
    expect(
      document.querySelectorAll('.watch-together__invite input[type="checkbox"]'),
    ).toHaveLength(0);
    expect(document.querySelector("details.watch-together__rights")).toBeNull();
    await submit(document.querySelector(".watch-together__invite form"));
    expect(heard.find((each) => each.methodAndPath === "POST /together/3/links")?.body).toEqual({
      hostNote: "Grandma",
    });
    mounted.unmount();
  });

  it("makes only the link when it is pressed again after the link failed, the session it started on", async () => {
    const heard: Heard[] = [];
    const services = servedBy(
      {
        ...theSheetsDevices,
        "POST /together": [
          200,
          {
            sessionId: 3,
            membershipCredential: "host-credential",
            isNew: true,
            details: { sessionId: 3, links: [], members: [karl] },
          },
        ],
        "POST /together/3/links": [
          refusal(503, "unavailable"),
          [201, { linkId: 4, secret: "defghjkmnpqrstvwxyz0123456789" }],
        ],
      },
      heard,
      "token",
    );
    const mounted = await invite(services);
    await enter(document.querySelector(".watch-together__invite input"), "Grandma");
    await submit(document.querySelector(".watch-together__invite form"));
    expect(document.querySelector('.watch-together__invite [role="alert"]')).not.toBeNull();
    expect(document.querySelector(".watch-together__invite > h3")?.textContent).toBe(
      "Invite someone to watch with you",
    );
    await submit(document.querySelector(".watch-together__invite form"));
    expect(askedOfWatchingWith(heard)).toEqual([
      "POST /together",
      "POST /together/3/links",
      "POST /together/3/links",
    ]);
    expect(document.querySelector(".watch-together__invite > h3")?.textContent).toBe(
      "The link for Grandma",
    );
    mounted.unmount();
  });

  it("offers Share… where the browser shares, handing it the link, and unfolds the link where Copy is refused", async () => {
    const shared: ShareData[] = [];
    Object.defineProperty(navigator, "share", {
      configurable: true,
      value: (data: ShareData): Promise<void> => {
        shared.push(data);
        return Promise.resolve();
      },
    });
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: () => Promise.reject(new Error("refused")) },
    });
    const services = servedBy(
      {
        ...theSheetsDevices,
        "POST /together": [
          200,
          {
            sessionId: 3,
            membershipCredential: "host-credential",
            isNew: true,
            details: { sessionId: 3, links: [], members: [karl] },
          },
        ],
        "POST /together/3/links": [201, { linkId: 4, secret: "defghjkmnpqrstvwxyz0123456789" }],
      },
      [],
      "token",
    );
    try {
      const mounted = await invite(services);
      await enter(document.querySelector(".watch-together__invite input"), "Grandma");
      await submit(document.querySelector(".watch-together__invite form"));
      await click(buttonWithText(document.body, "Share…"));
      expect(shared).toEqual([{ url: "http://orpheum.test/t#defghjkmnpqrstvwxyz0123456789" }]);
      const folded = document.querySelector("details:has(.watch-together__url)");
      expect(folded?.hasAttribute("open")).toBe(false);
      await click(buttonWithText(document.body, "Copy link"));
      expect(folded?.hasAttribute("open")).toBe(true);
      expect(document.body.textContent).toContain("This browser would not copy it");
      mounted.unmount();
    } finally {
      Reflect.deleteProperty(navigator, "share");
      Reflect.deleteProperty(navigator, "clipboard");
    }
  });

  it("offers no Share… where the browser cannot share", async () => {
    const services = servedBy(
      {
        ...theSheetsDevices,
        "POST /together": [
          200,
          {
            sessionId: 3,
            membershipCredential: "host-credential",
            isNew: true,
            details: { sessionId: 3, links: [], members: [karl] },
          },
        ],
        "POST /together/3/links": [201, { linkId: 4, secret: "defghjkmnpqrstvwxyz0123456789" }],
      },
      [],
      "token",
    );
    const mounted = await invite(services);
    await enter(document.querySelector(".watch-together__invite input"), "Grandma");
    await submit(document.querySelector(".watch-together__invite form"));
    expect(buttonWithText(document.body, "Copy link")).toBeDefined();
    expect(buttonWithText(document.body, "Share…")).toBeUndefined();
    expect(document.querySelector(".watch-together__link-text > p")?.textContent).toBe(
      "Scan the code with their phone, or send them the link any way you like.",
    );
    mounted.unmount();
  });
});

describe("the link to pass on, on a phone (the boards' PhoneFlowLink)", () => {
  atPhoneWidth({ vi, beforeEach, afterEach });

  it("says the phone's own words: the person beside it scans, or the link is sent", async () => {
    const services = servedBy(
      {
        ...theSheetsDevices,
        "POST /together": [
          200,
          {
            sessionId: 3,
            membershipCredential: "host-credential",
            isNew: true,
            details: { sessionId: 3, links: [], members: [karl] },
          },
        ],
        "POST /together/3/links": [201, { linkId: 4, secret: "defghjkmnpqrstvwxyz0123456789" }],
      },
      [],
      "token",
    );
    const mounted = await invite(services);
    await enter(document.querySelector(".watch-together__invite input"), "Grandma");
    await submit(document.querySelector(".watch-together__invite form"));
    expect(document.querySelector(".watch-together__link-text > p")?.textContent).toBe(
      "Let them scan the code, or send them the link.",
    );
    mounted.unmount();
  });
});
