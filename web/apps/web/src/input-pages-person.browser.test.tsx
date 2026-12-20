// SPDX-License-Identifier: MPL-2.0

/**
 * The app's pages walked with a remote's keys in a real browser, as input-pages.browser.test.tsx
 * walks them, here This device, Your account, sign-in and Watch Together: each arrived at, every
 * control on it reached by arrows, one chosen, and Back finding focus where it was.
 */

// Every page's ground, as the client's entry lays it (client-main.tsx): its tokens and base rules.
import "./tokens.css";
import "./base.css";
import "./i18n.ts";

import { afterEach, describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";

import { chooseOk, okChoice } from "./controller-choice.ts";
import { createSession } from "./session.ts";
import { fakeTogetherServer } from "./test-together.ts";
import { screens, signedIn, devices, filmDetail, remoteWalk } from "./test-walk.tsx";
import {
  focusedName,
  isFocusIn,
  mountAfterTheOpening,
  mountApp,
  walkServices,
  type Walking,
} from "./test-walk.tsx";

const { press, pressUntil, drawn, unreachedInMain, unreachedIn } = remoteWalk({
  expect,
  keyboard: async (keys) => {
    await userEvent.keyboard(keys);
  },
});

/** The session the walk starts, as POST /together and GET /together/3 answer it. */
const hostedSession = {
  sessionId: 3,
  links: [{ id: 4, hostNote: "Grandma" }],
  members: [{ id: 1, name: "Karl", isHost: true }],
};

describe.each(screens)("the pages by a remote's keys, on $name", ({ width, height }) => {
  let walking: Walking | undefined;
  afterEach(() => {
    walking?.unmount();
    walking = undefined;
  });

  it("chooses a controller's OK on This device by arrows and OK, every control reached", async () => {
    chooseOk("automatic");
    await page.viewport(width, height);
    walking = await mountApp(
      walkServices({ ...signedIn, "GET /me/devices": { devices: [] } }, "/this-device"),
    );
    await drawn('input[value="right"]');
    try {
      // No device listed, so no Rename to arrive at.
      expect(await unreachedInMain({ hasArrival: false })).toEqual([]);
      document.querySelector<HTMLElement>('input[value="automatic"]')?.focus();
      expect(
        await pressUntil(
          "{ArrowDown}",
          () => document.activeElement?.getAttribute("value") === "right",
        ),
      ).toBe(true);
      await press("{Enter}");
      expect(okChoice()).toBe("right");
    } finally {
      chooseOk("automatic");
    }
  });

  it("goes Down from This device's Rename, its arrival, to the controller's choices", async () => {
    await page.viewport(width, height);
    walking = await mountAfterTheOpening(
      walkServices({ ...signedIn, "GET /me/devices": { devices: devices(1) } }, "/this-device"),
    );
    await expect.poll(focusedName).toBe("Rename");
    expect(await unreachedInMain()).toEqual([]);
    document.querySelector<HTMLElement>(".your-devices__name button")?.focus();
    expect(
      await pressUntil(
        "{ArrowDown}",
        () => document.activeElement?.getAttribute("type") === "radio",
      ),
    ).toBe(true);
  });

  it("goes Right on Your account from the code, its arrival, to the name and Activate, Down to every control, the devices past five behind All devices", async () => {
    await page.viewport(width, height);
    walking = await mountApp(
      walkServices({ ...signedIn, "GET /me/devices": { devices: devices(7) } }, "/account"),
    );
    await drawn("details.your-devices__all");
    await expect
      .poll(() => document.activeElement?.classList.contains("device-activation__code-field"))
      .toBe(true);
    expect(await unreachedInMain()).toEqual([]);
    document.querySelector<HTMLElement>(".device-activation__code-field")?.focus();
    await press("{ArrowRight}");
    // The device's name: the field beside the code.
    expect(document.activeElement?.getAttribute("maxlength")).toBe("100");
    await press("{ArrowRight}");
    // Activate stands beside the name, or under the code where the frame of the person's own
    // pages (D724 §4) leaves the form no room for it on their line (Firefox at a Fire TV's width):
    // there it is Down from the code, the field over it.
    if (focusedName() !== "Activate") {
      await press("{ArrowLeft}{ArrowDown}");
    }
    expect(focusedName()).toBe("Activate");
    expect(document.querySelectorAll(".your-devices__device")).toHaveLength(5);
    expect(await pressUntil("{ArrowDown}", () => focusedName() === "All devices (7)", 30)).toBe(
      true,
    );
  });

  it("reaches every control of the sign-in page and types in its fields", async () => {
    await page.viewport(width, height);
    const services = walkServices({ "GET /client-settings": {} });
    const signedOut = { ...services, session: createSession(undefined) };
    walking = await mountApp(signedOut);
    await drawn("input[name=name]");
    expect(await unreachedInMain()).toEqual([]);
    document.querySelector<HTMLElement>("input[name=name]")?.focus();
    await press("karl");
    expect(document.querySelector<HTMLInputElement>("input[name=name]")?.value).toBe("karl");
    // Down leaves the one-line field for the next, as on a TV's form.
    await press("{ArrowDown}");
    expect(document.activeElement?.getAttribute("type")).toBe("password");
  });

  it("starts Watch Together by OK in its dialog, opened from a title's page, reaches every control of its session, and Back from its invite closes it (D384 §2, D722 §7)", async () => {
    window.sessionStorage.clear();
    await page.viewport(width, height);
    const server = fakeTogetherServer();
    walking = await mountApp({
      ...walkServices(
        {
          ...signedIn,
          "GET /items/103": filmDetail(103, "Film 3"),
          "GET /me/together": { sessions: [] },
          "GET /me/devices": { devices: [] },
          // POST /together answers the session's details, which GET /together/3 reads again (D478).
          "POST /together": {
            sessionId: 3,
            membershipCredential: "host-credential",
            isNew: true,
            details: hostedSession,
          },
          "GET /together/3": hostedSession,
          "POST /together/3/links": { linkId: 4, secret: "s3cret" },
        },
        "/titles/103",
      ),
      openTogetherSocket: server.openSocket,
    });
    // The live connection opens once the page knows who is signed in (D469 §4), and says what
    // this device casts: nothing, so the Play button's picker lists its choices.
    await expect.poll(() => server.openedCount()).toBeGreaterThan(0);
    await server.accept();
    await server.say({ type: "sending" });
    // Watch together is the Play button's picker's last choice (D740 §1).
    const where = (): HTMLElement | null => document.querySelector(".play-button__where");
    await expect.poll(() => where() !== null).toBe(true);
    where()?.focus();
    await press("{Enter}");
    await drawn('dialog[aria-label="Play on"][open]');
    expect(await pressUntil("{ArrowDown}", () => focusedName().startsWith("Watch together"))).toBe(
      true,
    );
    await press("{Enter}");
    // Its code loads as the dialog is first shown (later-screens.tsx). With no session on, it opens
    // on the invite, whose Make link starts the session (D740's slice 5).
    await drawn("dialog[open] .watch-together__make-link");
    const title = { screen: "title", itemId: 103 };
    expect(walking.services.navigation.route()).toMatchObject(title);
    try {
      expect(isFocusIn(".watch-together__make-link")).toBe(true);
      await press("Grandma");
      expect(await pressUntil("{ArrowDown}", () => focusedName() === "Cancel")).toBe(true);
      await press("{ArrowRight}");
      expect(focusedName()).toBe("Make link");
      await press("{Enter}");
      await drawn("dialog[open] .watch-together__link");
      expect(await pressUntil("{ArrowDown}", () => focusedName() === "Invite someone else")).toBe(
        true,
      );
      await press("{ArrowRight}");
      expect(focusedName()).toBe("Done");
      await press("{Enter}");
      // Done closes Watch Together, the host back on the title's page, the session left on (the
      // owner, 2026-12-17); opened again, it is the session's own dialog.
      await expect.poll(() => document.querySelectorAll("dialog[open]").length).toBe(0);
      expect(walking.services.navigation.route()).toMatchObject(title);
      where()?.focus();
      await press("{Enter}");
      await drawn('dialog[aria-label="Play on"][open]');
      expect(
        await pressUntil("{ArrowDown}", () => focusedName().startsWith("Watch together")),
      ).toBe(true);
      await press("{Enter}");
      await drawn('dialog[aria-label="Watch Together"][open]');
      await expect.poll(() => document.body.textContent).toContain("Grandma");
      await press("{ArrowDown}");
      expect(await unreachedIn('dialog[aria-label="Watch Together"]')).toEqual([]);
      const invite = [
        ...document.querySelectorAll<HTMLElement>('dialog[aria-label="Watch Together"] button'),
      ].find((button) => button.textContent === "Invite someone");
      invite?.focus();
      await press("{Enter}");
      // Drawn in the place of the session's controls, inside the dialog (D752 §4).
      await drawn('dialog[aria-label="Watch Together"][open] .watch-together__make-link');
      expect(document.querySelectorAll("dialog[open]")).toHaveLength(1);
      // Down from its field reaches its foot: a link asks only who it is for (R24, D752 §7).
      await press("{ArrowDown}");
      expect(focusedName()).toBe("Cancel");
      // Back closes Watch Together, the invite drawn in it, the page staying.
      await press("{Escape}");
      await expect.poll(() => document.querySelectorAll("dialog[open]").length).toBe(0);
      expect(walking.services.navigation.route()).toMatchObject(title);
    } finally {
      window.sessionStorage.clear();
    }
  });
});
