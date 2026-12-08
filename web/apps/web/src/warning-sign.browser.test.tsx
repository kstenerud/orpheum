// SPDX-License-Identifier: MPL-2.0

/**
 * A warning sign walked by a mouse, a keyboard and a remote's keys in a real browser (D278 §2;
 * warning-sign.tsx): it opens what is wrong in the help button's pop-up (help-button.tsx's
 * NoteButton, the owner, 2026-11-28), drawn whole on the screen even from a box that cuts off what
 * overflows it, and closes it again, focus back on the sign.
 */

// Every page's ground, as the client's entry lays it (client-main.tsx): its tokens and base rules.
import "./tokens.css";
import "./base.css";
import "./i18n.ts";

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";

import { startInput, type Input } from "./input-commands.ts";
import { mount, type Mounted } from "./test-dom.tsx";
import { WarningSign } from "./warning-sign.tsx";
import { IsAdminContext } from "./is-admin.ts";

const fix = "Give the media node the folder, then scan it again.";

let input: Input | undefined;
let mounted: Mounted | undefined;

beforeEach(async () => {
  input = startInput({ goBack: () => false });
  await page.viewport(960, 600);
  mounted = await mount(
    <IsAdminContext value>
      <main>
        <div>
          <button type="button">Above</button>
        </div>
        {/* A box as small as a row, cutting off what overflows it, as a card or a bar does. */}
        <div style={{ overflow: "hidden", height: "3rem", width: "6rem" }}>
          <WarningSign summary="This folder cannot be read" forAdmin={fix} />
        </div>
      </main>
    </IsAdminContext>,
  );
});

afterEach(() => {
  input?.stop();
  input = undefined;
  mounted?.unmount();
  mounted = undefined;
});

/** The sign. */
function sign(): HTMLElement {
  const found = document.querySelector<HTMLElement>(
    '[aria-label="What is wrong: This folder cannot be read"]',
  );
  if (found === null) {
    throw new Error("no warning sign");
  }
  return found;
}

/** What is wrong, shown, if it is open. */
const shownNote = (): HTMLElement | null | undefined =>
  document.querySelector("dialog[open]")?.querySelector<HTMLElement>(".help-note");

/** Where element is drawn; it must be there. */
function boxOf(element: Element | null | undefined): DOMRect {
  if (element === null || element === undefined) {
    throw new Error("nothing drawn");
  }
  return element.getBoundingClientRect();
}

describe("a warning sign", () => {
  it("opens what is wrong by a click, drawn whole outside the box that cuts its row, Escape closing it", async () => {
    await userEvent.click(sign());
    await expect.poll(() => shownNote()?.textContent).toContain(fix);
    const note = boxOf(shownNote());
    expect(note.height).toBeGreaterThan(sign().getBoundingClientRect().height);
    expect(note.left).toBeGreaterThanOrEqual(0);
    expect(note.right).toBeLessThanOrEqual(960);
    expect(note.bottom).toBeLessThanOrEqual(600);
    // Drawn on top: the point at its middle is the note's, not the page's under it.
    const middle = document.elementFromPoint(
      (note.left + note.right) / 2,
      (note.top + note.bottom) / 2,
    );
    expect(shownNote()?.contains(middle)).toBe(true);
    await userEvent.keyboard("{Escape}");
    await expect.poll(() => document.querySelector("dialog[open]")).toBeNull();
    expect(document.activeElement).toBe(sign());
  });

  it("is reached by a remote's Down and opened by OK, focus in the pop-up, Back closing it", async () => {
    document.querySelector<HTMLButtonElement>("button")?.focus();
    await userEvent.keyboard("{ArrowDown}");
    expect(document.activeElement).toBe(sign());
    await userEvent.keyboard("{Enter}");
    await expect.poll(() => shownNote()?.textContent).toContain(fix);
    await expect.poll(() => document.activeElement?.closest("dialog[open]")).not.toBeNull();
    expect(sign().getAttribute("aria-expanded")).toBe("true");
    await userEvent.keyboard("{Escape}");
    await expect.poll(() => document.querySelector("dialog[open]")).toBeNull();
    expect(document.activeElement).toBe(sign());
    expect(sign().getAttribute("aria-expanded")).toBe("false");
  });
});
