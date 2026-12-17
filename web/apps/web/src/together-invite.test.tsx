// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

/**
 * Inviting someone in one step (D740's slice 5): with no session on, Watch Together opens on the
 * invite, whose Make link starts the session and makes the link; the link shown to pass on.
 */

import type { JSX, ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { timeText } from "./date-time-text.ts";
import { i18n } from "./i18n.ts";
import {
  buttonWithText,
  click,
  enter,
  mount,
  refusal,
  servedBy,
  settleUntil,
  submit,
  type Heard,
} from "./test-dom.tsx";
import { MeContext, useMe } from "./signed-in-me.ts";
import { atPhoneWidth } from "./test-phone-width.ts";
import { withServices } from "./test-services.tsx";
import { TogetherDialog } from "./together-dialog.tsx";

/** Watch Together's dialog, open over the page, as the tray's sign opens it (D384 §2). */
function WatchTogether(props: { readonly onClose?: () => void }): JSX.Element {
  return <TogetherDialog onClose={props.onClose ?? (() => undefined)} />;
}

/** Who is signed in, read as the shell reads it and shared with what is under it (app.tsx). */
function SignedIn(props: { readonly children: ReactNode }): JSX.Element {
  return <MeContext value={useMe()}>{props.children}</MeContext>;
}

const karl = { id: 1, name: "Karl", isHost: true };
/** When a link made stops admitting anyone, in Unix milliseconds (D346). */
const expiresAt = Date.UTC(2026, 11, 17, 20, 30);
/** A link's rights, every one (D271 §4, D471 §2). */
const allRights = { canPlayPause: true, canSeek: true, canNext: true };
/** A link's rights with moving the position and the episode withheld. */
const pauseOnly = { canPlayPause: true, canSeek: false, canNext: false };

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
  it("opens on the invite with no session on, and Make link starts the session and makes the link in one step (D740's slice 5)", async () => {
    const heard: Heard[] = [];
    let closed = 0;
    const services = servedBy(
      {
        "POST /together": [
          200,
          {
            sessionId: 3,
            membershipCredential: "host-credential",
            isNew: true,
            details: { sessionId: 3, nextRights: allRights, links: [], members: [karl] },
          },
        ],
        "GET /together/3": [
          200,
          {
            sessionId: 3,
            nextRights: allRights,
            links: [{ id: 4, rights: pauseOnly, hostNote: "Grandma" }],
            members: [karl],
          },
        ],
        "POST /together/3/links": [201, { linkId: 4, secret: "s3cret", expiresAt }],
      },
      heard,
      "token",
    );
    const mounted = await mount(
      withServices(
        <WatchTogether
          onClose={() => {
            closed += 1;
          }}
        />,
        services,
      ),
    );
    expect(document.querySelector(".modal-dialog__head")?.textContent).toBe(
      "Invite someone to watch with you",
    );
    // Under the buttons it speaks of, as the boards' FlowInvite places it.
    expect(
      document.querySelector(".modal-dialog__foot .action-row__buttons + p")?.textContent,
    ).toBe("Your session starts when you make the link. Cancel leaves Watch together off.");
    // Nothing is started by opening it: Cancel leaves Watch Together off.
    expect(heard).toEqual([]);
    expect(window.sessionStorage.getItem("orpheum.together.host")).toBeNull();
    await enter(document.querySelector(".watch-together__dialog input"), "Grandma");
    await submit(document.querySelector(".watch-together__dialog form"));
    expect(heard.map((each) => each.methodAndPath)).toEqual([
      "POST /together",
      "POST /together/3/links",
    ]);
    // Before the session is on, what the link gives is the server's: the host's last (D740 §3).
    expect(heard[1]?.body).toEqual({ hostNote: "Grandma" });
    expect(window.sessionStorage.getItem("orpheum.together.host")).toContain("host-credential");
    // The link to pass on replaces the invite: its QR code, Copy link, and the text folded away.
    expect(document.querySelector(".modal-dialog__head")?.textContent).toBe("The link for Grandma");
    expect(document.querySelector('img[alt="QR code for Grandma\'s link"]')).not.toBeNull();
    expect(buttonWithText(document.body, "Copy link")).toBeDefined();
    const folded = document.querySelector("details:has(.watch-together__url)");
    expect(folded?.hasAttribute("open")).toBe(false);
    expect(folded?.querySelector("summary")?.textContent).toBe("Show the link");
    expect(folded?.querySelector("output")?.textContent).toBe(
      "http://orpheum.test/together#s3cret",
    );
    // It says until when it admits Grandma: an hour from its making, by the server's setting (D346).
    expect(document.body.textContent).toContain(
      `It works once, for Grandma, until ${timeText(expiresAt, i18n.language)}.`,
    );
    // Done closes Watch Together's dialog, the host back to what they were doing: the session stays
    // on, and nothing more is asked (the owner, 2026-12-17).
    await click(buttonWithText(document.body, "Done"));
    expect(closed).toBe(1);
    expect(heard.map((each) => each.methodAndPath)).toEqual([
      "POST /together",
      "POST /together/3/links",
    ]);
    expect(window.sessionStorage.getItem("orpheum.together.host")).toContain("host-credential");
    mounted.unmount();
  });

  it("leaves Watch Together off when the invite is cancelled (D740's slice 5)", async () => {
    const heard: Heard[] = [];
    let closed = 0;
    const services = servedBy({}, heard, "token");
    const mounted = await mount(
      withServices(
        <TogetherDialog
          onClose={() => {
            closed += 1;
          }}
        />,
        services,
      ),
    );
    await click(buttonWithText(document.body, "Cancel"));
    expect(closed).toBe(1);
    expect(heard).toEqual([]);
    mounted.unmount();
  });

  it("goes back to the invite from a link by Invite someone else, the next link in the same session", async () => {
    const heard: Heard[] = [];
    const services = servedBy(
      {
        "POST /together": [
          200,
          {
            sessionId: 3,
            membershipCredential: "host-credential",
            isNew: true,
            details: { sessionId: 3, nextRights: allRights, links: [], members: [karl] },
          },
        ],
        "POST /together/3/links": [
          [201, { linkId: 4, secret: "s3cret" }],
          [201, { linkId: 5, secret: "an0ther" }],
        ],
      },
      heard,
      "token",
    );
    const mounted = await mount(withServices(<WatchTogether />, services));
    await enter(document.querySelector(".watch-together__dialog input"), "Grandma");
    await submit(document.querySelector(".watch-together__dialog form"));
    await click(buttonWithText(document.body, "Invite someone else"));
    expect(document.querySelector(".modal-dialog__head")?.textContent).toBe(
      "Invite someone to watch with you",
    );
    // The session is on now: the invite no longer says making the link starts it.
    expect(document.body.textContent).not.toContain("Your session starts when you make the link.");
    const note = document.querySelector<HTMLInputElement>(".watch-together__dialog input");
    expect(note?.value).toBe("");
    await enter(note, "a cousin");
    await submit(document.querySelector(".watch-together__dialog form"));
    expect(heard.map((each) => each.methodAndPath)).toEqual([
      "POST /together",
      "POST /together/3/links",
      "POST /together/3/links",
    ]);
    expect(document.querySelector(".modal-dialog__head")?.textContent).toBe(
      "The link for a cousin",
    );
    mounted.unmount();
  });

  it("starts the invite's boxes from the rights the host's last link gave, as /me says, and from a link just made (D740 §3)", async () => {
    const heard: Heard[] = [];
    const services = servedBy(
      {
        "GET /me": [
          200,
          {
            id: 1,
            name: "Karl",
            isAdmin: true,
            canHostWatchTogether: true,
            nextLinkRights: pauseOnly,
          },
        ],
        "POST /together": [
          200,
          {
            sessionId: 3,
            membershipCredential: "host-credential",
            isNew: true,
            details: { sessionId: 3, nextRights: pauseOnly, links: [], members: [karl] },
          },
        ],
        "POST /together/3/links": [
          [201, { linkId: 4, secret: "s3cret" }],
          [201, { linkId: 5, secret: "an0ther" }],
        ],
      },
      heard,
      "token",
    );
    const mounted = await mount(
      withServices(
        <SignedIn>
          <WatchTogether />
        </SignedIn>,
        services,
      ),
    );
    const boxes = (): HTMLInputElement[] => [
      ...document.querySelectorAll<HTMLInputElement>(
        '.watch-together__rights input[type="checkbox"]',
      ),
    ];
    // Before any session is on, the boxes start from what /me says the last link gave.
    await settleUntil(() => boxes().length > 0);
    expect(boxes().map((box) => box.checked)).toEqual([true, false, false]);
    await click(boxes()[1]);
    await click(boxes()[2]);
    await enter(document.querySelector(".watch-together__dialog input"), "Grandma");
    await submit(document.querySelector(".watch-together__dialog form"));
    expect(heard.find((each) => each.methodAndPath === "POST /together/3/links")?.body).toEqual({
      hostNote: "Grandma",
      rights: allRights,
    });
    // The next link starts from the one just made, with nothing read again.
    await click(buttonWithText(document.body, "Invite someone else"));
    expect(boxes().map((box) => box.checked)).toEqual([true, true, true]);
    expect(heard.filter((each) => each.methodAndPath === "GET /me")).toHaveLength(1);
    mounted.unmount();
  });

  it("folds what a link gives under a line saying it, the boxes inside it (D740 §3)", async () => {
    hostSession();
    const heard: Heard[] = [];
    const services = servedBy(
      {
        "GET /together/3": [
          200,
          { sessionId: 3, nextRights: allRights, links: [], members: [karl] },
        ],
        "POST /together/3/links": [201, { linkId: 4, secret: "s3cret" }],
      },
      heard,
      "token",
    );
    const mounted = await mount(withServices(<WatchTogether />, services));
    await click(buttonWithText(mounted.container, "Invite someone"));
    await enter(document.querySelector(".watch-together__dialog input"), "Grandma");
    const fold = document.querySelector("details.watch-together__rights");
    const summary = (): string | undefined => fold?.querySelector("summary")?.textContent;
    expect(fold?.hasAttribute("open")).toBe(false);
    // The link starts with what the host's last gave; the host withholds moving the position, and
    // the next or previous episode (D271 §4, D471 §2).
    const boxes = [...(fold?.querySelectorAll<HTMLInputElement>('input[type="checkbox"]') ?? [])];
    expect(boxes.map((box) => box.checked)).toEqual([true, true, true]);
    const [mayPause, maySeek, mayNext] = boxes;
    expect(mayNext?.closest("label")?.textContent).toContain(
      "They may put on the next or previous episode for everyone",
    );
    await click(maySeek);
    await click(mayNext);
    expect(summary()).toBe("What they can do: play and pause");
    await click(mayPause);
    expect(summary()).toBe("What they can do: only watch");
    await click(mayPause);
    // The boxes say what the link starts with; no line repeats where it came from (the owner,
    // 2026-12-17).
    expect(document.body.textContent).not.toContain("Same as you allowed last time.");
    await submit(document.querySelector(".watch-together__dialog form"));
    expect(heard.find((each) => each.methodAndPath === "POST /together/3/links")?.body).toEqual({
      hostNote: "Grandma",
      rights: pauseOnly,
    });
    mounted.unmount();
  });

  it("makes only the link when it is pressed again after the link failed, the session it started on", async () => {
    const heard: Heard[] = [];
    const services = servedBy(
      {
        "POST /together": [
          200,
          {
            sessionId: 3,
            membershipCredential: "host-credential",
            isNew: true,
            details: { sessionId: 3, nextRights: allRights, links: [], members: [karl] },
          },
        ],
        "POST /together/3/links": [
          refusal(503, "unavailable"),
          [201, { linkId: 4, secret: "s3cret" }],
        ],
      },
      heard,
      "token",
    );
    const mounted = await mount(withServices(<WatchTogether />, services));
    await enter(document.querySelector(".watch-together__dialog input"), "Grandma");
    await submit(document.querySelector(".watch-together__dialog form"));
    expect(document.querySelector('.watch-together__dialog [role="alert"]')).not.toBeNull();
    expect(document.querySelector(".modal-dialog__head")?.textContent).toBe(
      "Invite someone to watch with you",
    );
    await submit(document.querySelector(".watch-together__dialog form"));
    expect(heard.map((each) => each.methodAndPath)).toEqual([
      "POST /together",
      "POST /together/3/links",
      "POST /together/3/links",
    ]);
    expect(document.querySelector(".modal-dialog__head")?.textContent).toBe("The link for Grandma");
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
        "POST /together": [
          200,
          {
            sessionId: 3,
            membershipCredential: "host-credential",
            isNew: true,
            details: { sessionId: 3, nextRights: allRights, links: [], members: [karl] },
          },
        ],
        "POST /together/3/links": [201, { linkId: 4, secret: "s3cret" }],
      },
      [],
      "token",
    );
    try {
      const mounted = await mount(withServices(<WatchTogether />, services));
      await enter(document.querySelector(".watch-together__dialog input"), "Grandma");
      await submit(document.querySelector(".watch-together__dialog form"));
      await click(buttonWithText(document.body, "Share…"));
      expect(shared).toEqual([{ url: "http://orpheum.test/together#s3cret" }]);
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
        "POST /together": [
          200,
          {
            sessionId: 3,
            membershipCredential: "host-credential",
            isNew: true,
            details: { sessionId: 3, nextRights: allRights, links: [], members: [karl] },
          },
        ],
        "POST /together/3/links": [201, { linkId: 4, secret: "s3cret" }],
      },
      [],
      "token",
    );
    const mounted = await mount(withServices(<WatchTogether />, services));
    await enter(document.querySelector(".watch-together__dialog input"), "Grandma");
    await submit(document.querySelector(".watch-together__dialog form"));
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
        "POST /together": [
          200,
          {
            sessionId: 3,
            membershipCredential: "host-credential",
            isNew: true,
            details: { sessionId: 3, nextRights: allRights, links: [], members: [karl] },
          },
        ],
        "POST /together/3/links": [201, { linkId: 4, secret: "s3cret" }],
      },
      [],
      "token",
    );
    const mounted = await mount(withServices(<WatchTogether />, services));
    await enter(document.querySelector(".watch-together__dialog input"), "Grandma");
    await submit(document.querySelector(".watch-together__dialog form"));
    expect(document.querySelector(".watch-together__link-text > p")?.textContent).toBe(
      "Let them scan the code, or send them the link.",
    );
    mounted.unmount();
  });
});
