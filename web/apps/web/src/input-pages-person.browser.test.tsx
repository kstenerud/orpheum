// SPDX-License-Identifier: MPL-2.0

/**
 * The app's pages walked with a remote's keys in a real browser, as input-pages.browser.test.tsx
 * walks them, here This device, Devices, sign-in and Watch Together: each arrived at, every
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

const { press, pressUntil, drawn, unreachedInMain } = remoteWalk({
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
    chooseOk("automatic");
  });

  it("chooses a controller's OK on This device by arrows and OK, every control reached", async () => {
    // The choice is offered where a controller was connected or a choice is kept (D838 K74): kept.
    chooseOk("bottom");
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
    chooseOk("bottom");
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

  it("goes Right on Devices from the code, the first arrow's, to the name and Activate, Down to every control, the devices past five behind All devices", async () => {
    await page.viewport(width, height);
    walking = await mountApp(
      walkServices({ ...signedIn, "GET /me/devices": { devices: devices(7) } }, "/devices"),
    );
    await drawn("details.your-devices__all");
    // The code's keyboard waits for the person (D845): the first arrow goes into it.
    await press("{ArrowDown}");
    expect(document.activeElement?.classList.contains("device-activation__code-field")).toBe(true);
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
    expect(document.querySelectorAll(".your-devices__list > li")).toHaveLength(5);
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
    // Its fields' keyboard waits for the person (D845): the first arrow goes into the form.
    expect(await unreachedInMain({ hasArrival: false })).toEqual([]);
    document.querySelector<HTMLElement>("input[name=name]")?.focus();
    await press("karl");
    expect(document.querySelector<HTMLInputElement>("input[name=name]")?.value).toBe("karl");
    // Down leaves the one-line field for the next, as on a TV's form.
    await press("{ArrowDown}");
    expect(document.activeElement?.getAttribute("type")).toBe("password");
  });

  it("starts Watch Together by OK in the session sheet, opened from a title's page by the bar's pill, makes a link in it, and Done closes it (D384 §2, D752 §4, D755 §3, D766 §3)", async () => {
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
    // this device casts: nothing.
    await expect.poll(() => server.openedCount()).toBeGreaterThan(0);
    await server.accept();
    await server.say({ type: "sending" });
    // Watch Together starts in the session sheet the bar's pill opens, Play having no picker (D752
    // §4, D755 §3, D766 §3).
    const pill = (): HTMLElement | null =>
      document.querySelector<HTMLElement>(".now-playing .session-chip");
    await expect.poll(() => pill() !== null).toBe(true);
    pill()?.focus();
    await press("{Enter}");
    const sheet = 'dialog[aria-label="Playing on and watching with"][open]';
    await drawn(sheet);
    expect(await pressUntil("{ArrowDown}", () => focusedName() === "Invite someone")).toBe(true);
    await press("{Enter}");
    // The invite is drawn in Watching with's place, its Make link starting the session (D752 §4).
    await drawn(`${sheet} .watch-together__make-link`);
    const title = { screen: "title", itemId: 103 };
    expect(walking.services.navigation.route()).toMatchObject(title);
    try {
      expect(isFocusIn(".watch-together__make-link")).toBe(true);
      await press("Grandma");
      expect(await pressUntil("{ArrowDown}", () => focusedName() === "Cancel")).toBe(true);
      await press("{ArrowRight}");
      expect(focusedName()).toBe("Make link");
      await press("{Enter}");
      await drawn(`${sheet} .watch-together__link`);
      expect(await pressUntil("{ArrowDown}", () => focusedName() === "Done")).toBe(true);
      await press("{Enter}");
      // Done closes the sheet, the session left on and the page staying.
      await expect.poll(() => document.querySelectorAll("dialog[open]").length).toBe(0);
      expect(walking.services.navigation.route()).toMatchObject(title);
    } finally {
      window.sessionStorage.clear();
    }
  });
});
