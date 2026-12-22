// SPDX-License-Identifier: MPL-2.0

/**
 * The session sheet's Watching with (together-watching-with.tsx, together-people.tsx), Watch
 * Together's one place (D752 §4), as a real browser runs it, by the dialogs' rules (dialogs-spec, D538 §2–§4): Invite someone is drawn in the place of the
 * session's controls, inside the dialog (D752 §4), and starts on its one field, the ring showing;
 * Cancel brings the controls back, focus on Invite someone; a click, a tap, the keyboard and a
 * remote's arrows and OK reach it alike; and it stays inside the screen at each width.
 */

import "./tokens.css";
import "./base.css";
import "./i18n.ts";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";

import { keepDeviceOnRoot } from "./device-on-root.ts";
import { startInput, type Input } from "./input-commands.ts";
import { mount, servedBy, settleAnswers, type Mounted } from "./test-dom.tsx";
import { focusedName, isRingShown, partWidths, tapOn } from "./test-parts.ts";
import { withInputLayer } from "./test-input-layer.tsx";
import { onTelevision } from "./test-television.ts";
import { theSheetsDevices } from "./test-together.ts";
import { SessionSheet } from "./session-sheet.tsx";

const karl = { id: 1, name: "Karl", isHost: true };

let input: Input | undefined;
let mounted: Mounted | undefined;

beforeEach(async () => {
  window.sessionStorage.clear();
  window.sessionStorage.setItem(
    "orpheum.together.host",
    JSON.stringify({ sessionId: 3, credential: "host-credential" }),
  );
  input = startInput({ goBack: () => false });
  await page.viewport(1280, 800);
  const services = servedBy(
    { ...theSheetsDevices, "GET /together/3": [200, { sessionId: 3, links: [], members: [karl] }] },
    [],
    "token",
  );
  mounted = await mount(
    withInputLayer(<SessionSheet section="watchingWith" onClose={() => undefined} />, services),
  );
  await settleAnswers();
});

afterEach(() => {
  input?.stop();
  input = undefined;
  mounted?.unmount();
  mounted = undefined;
  window.sessionStorage.clear();
});

/** The button named text in the dialog shown. */
function button(text: string): HTMLElement {
  const found = [
    ...document.querySelectorAll<HTMLElement>("dialog[open]:not([data-replaced]) button"),
  ].find((each) => each.textContent.trim() === text);
  if (found === undefined) {
    throw new Error(`no button ${text}`);
  }
  return found;
}

/** The heading shown: the invite's where it is drawn, else the sheet's name. */
function shownHeading(): string | undefined {
  const shown = document.querySelector("dialog[open]:not([data-replaced])");
  return (
    shown?.querySelector(".watch-together__invite > h3")?.textContent ??
    shown?.getAttribute("aria-label") ??
    undefined
  );
}

/** Whether focus is on the field of Invite someone. */
function isOnTheField(): boolean {
  return (document.activeElement?.closest(".watch-together__make-link input") ?? null) !== null;
}

describe("Watch Together's Invite someone, by every way of pressing it", () => {
  it("is drawn inside Watch Together at a click, starting on its field, and Cancel gives focus back to Invite someone", async () => {
    await userEvent.click(button("Invite someone"));
    expect(shownHeading()).toBe("Invite someone to watch with you");
    expect(document.querySelectorAll("dialog[open]:not([data-replaced])")).toHaveLength(1);
    expect(isOnTheField()).toBe(true);
    await userEvent.click(button("Cancel"));
    expect(shownHeading()).toBe("Playing on and watching with");
    expect(document.activeElement).toBe(button("Invite someone"));
  });

  it("opens at a tap, and a tap on Cancel closes it, focus back on Invite someone", async () => {
    tapOn(button("Invite someone"));
    await expect.poll(shownHeading).toBe("Invite someone to watch with you");
    tapOn(button("Cancel"));
    await expect.poll(shownHeading).toBe("Playing on and watching with");
    expect(document.activeElement).toBe(button("Invite someone"));
  });

  it("is walked by a keyboard: Enter opens it on its field, ringed, and Enter on Cancel leaves it", async () => {
    button("Invite someone").focus();
    await userEvent.keyboard("{Enter}");
    expect(isOnTheField()).toBe(true);
    expect(isRingShown()).toBe(true);
    button("Cancel").focus();
    await userEvent.keyboard("{Enter}");
    expect(shownHeading()).toBe("Playing on and watching with");
    expect(document.activeElement).toBe(button("Invite someone"));
  });

  it("is reached by a remote's arrows and OK, its foot's Cancel by Down and Make link by Right, focus never on nothing", async () => {
    button("Invite someone").focus();
    await userEvent.keyboard("{Enter}");
    expect(isOnTheField()).toBe(true);
    for (let press = 0; press < 6 && focusedName() !== "Cancel"; press += 1) {
      await userEvent.keyboard("{ArrowDown}");
      expect(document.activeElement).not.toBe(document.body);
    }
    expect(focusedName()).toBe("Cancel");
    await userEvent.keyboard("{ArrowRight}");
    expect(focusedName()).toBe("Make link");
    expect(isRingShown()).toBe(true);
  });

  it("stays inside the screen at each width, its choices a fingertip tall", async () => {
    for (const width of partWidths) {
      await page.viewport(width, 800);
      button("Invite someone").focus();
      await userEvent.keyboard("{Enter}");
      const dialog = document.querySelector("dialog[open]:not([data-replaced])");
      // Measured once it has risen: mid-rise, a fractional translate leaves the button's box a
      // float's error short of its height (43.99994 px under load), as admin-dialogs' invite met.
      await Promise.all(dialog?.getAnimations().map((animation) => animation.finished) ?? []);
      const box = dialog?.getBoundingClientRect();
      expect(box?.left, `${String(width)} px`).toBeGreaterThanOrEqual(0);
      expect(box?.right, `${String(width)} px`).toBeLessThanOrEqual(width);
      expect(button("Make link").getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
      await userEvent.click(button("Cancel"));
    }
  });
});

describe("Watch Together's invite on a television (D740's slice 12, board 46)", () => {
  afterEach(() => {
    // Run after the television's agent is restored (the last registered runs first), so the root
    // names this machine again for the next file.
    keepDeviceOnRoot();
  });
  onTelevision({ vi, beforeEach, afterEach });

  /** Whether element lies whole inside a 960×540 screen. */
  function isOnScreen(element: Element | null | undefined): boolean {
    const box = element?.getBoundingClientRect();
    return (
      box !== undefined && box.left >= 0 && box.top >= 0 && box.right <= 960 && box.bottom <= 540
    );
  }

  /**
   * Whether the shown sheet is on the screen with the invite whole in its body's view, none of it
   * scrolled away. The sheet holds Playing on above Watching with, so its body may scroll; the
   * invite is what must be seen whole (D752 §4). A scroll lands on a whole pixel, so the invite's
   * box, whose height is a fraction, may end less than a pixel past the body's.
   */
  function isShownWhole(): boolean {
    const shown = document.querySelector("dialog[open]:not([data-replaced])");
    const body = shown?.querySelector(".modal-dialog__body")?.getBoundingClientRect();
    const invite = shown?.querySelector(".watch-together__invite")?.getBoundingClientRect();
    return (
      isOnScreen(shown) &&
      body !== undefined &&
      invite !== undefined &&
      invite.top >= body.top &&
      invite.bottom < body.bottom + 1
    );
  }

  it("is slice 5's invite whole on 960×540: who it is for, then the QR, its until line, Copy and the foot", async () => {
    mounted?.unmount();
    keepDeviceOnRoot();
    await page.viewport(960, 540);
    const services = servedBy(
      {
        ...theSheetsDevices,
        "GET /together/3": [200, { sessionId: 3, links: [], members: [karl] }],
        "POST /together/3/links": [
          201,
          { linkId: 4, secret: "s3cret", expiresAtMs: Date.UTC(2026, 11, 18, 21, 0) },
        ],
      },
      [],
      "token",
    );
    mounted = await mount(
      withInputLayer(<SessionSheet section="watchingWith" onClose={() => undefined} />, services),
    );
    await settleAnswers();
    await userEvent.click(button("Invite someone"));
    await userEvent.keyboard("Grandma");
    // A link asks only who it is for, giving no control (R24, D752 §7).
    expect(isShownWhole(), "the invite").toBe(true);
    expect(isOnScreen(button("Make link")), "Make link").toBe(true);
    await userEvent.click(button("Make link"));
    await expect.poll(() => document.querySelector(".watch-together__link")).not.toBeNull();
    // The body scrolls the link's invite into view a frame or more after the link is drawn (F17).
    await expect.poll(isShownWhole, { message: "the link" }).toBe(true);
    expect(isOnScreen(document.querySelector(".qr-code")), "the QR").toBe(true);
    expect(isOnScreen(document.querySelector(".watch-together__aside")), "until").toBe(true);
    expect(isOnScreen(button("Copy link")), "Copy").toBe(true);
    expect(isOnScreen(button("Invite someone else")), "Invite someone else").toBe(true);
    const foot = document.querySelector(
      "dialog[open]:not([data-replaced]) .watch-together__invite > .cluster",
    );
    expect(isOnScreen(foot), "its foot, Done").toBe(true);
  });
});
