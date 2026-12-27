// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

/**
 * The sheet's Playing and Take over (D872 §1–§5, session-playing.tsx): the person's devices with a
 * film open listed, this one first; another's press opening its facts; Take over resuming its film
 * here, warning first where this device cannot reach its receiver; and the dialog on the device
 * taken from.
 */

import "./i18n.ts";
import { afterEach, expect, it } from "vitest";

import { browserStorage, tabStorage } from "./browser-storage.ts";
import type { DevicePlaying } from "./my-playing.ts";
import { noteHostedElsewhere, readHostedElsewhere } from "./session-store.ts";
import { heldHere, keepHeldHere, readMembership } from "./together-storage.ts";
import { SessionSheet } from "./session-sheet.tsx";
import { MeContext } from "./signed-in-me.ts";
import {
  buttonWithText,
  click,
  mount,
  servedBy,
  settleUntil,
  type Answers,
  type Heard,
  type Mounted,
} from "./test-dom.tsx";
import { withServices } from "./test-services.tsx";
import { theSheetsDevices } from "./test-together.ts";
import type { Services } from "./services.ts";

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
  window.sessionStorage.clear();
  window.localStorage.clear();
});

const film = {
  fileId: 5,
  itemId: 50,
  filmName: "Film 5",
  durationMs: 6_000_000,
  positionMs: 1_200_000,
  isPlaying: true,
} as const;

const here: DevicePlaying = {
  ...film,
  deviceId: 1,
  deviceName: "Phone-Firefox",
  isThisDevice: true,
  sessionId: 11,
  receiver: { kind: "googleCast", name: "Chromecast 2", isReachable: false },
};
const mac: DevicePlaying = {
  ...film,
  deviceId: 2,
  deviceName: "Mac-Chrome",
  isThisDevice: false,
  sessionId: 12,
  receiver: { kind: "orpheum", name: "Attic TV", isReachable: true },
};
const tablet: DevicePlaying = {
  ...film,
  deviceId: 3,
  deviceName: "Tablet",
  isThisDevice: false,
  sessionId: 13,
  isPlaying: false,
};

const signedIn = {
  me: { state: "loading" },
  readMeAgain: () => undefined,
  keepMe: () => undefined,
} as const;

/** The sheet open, signed in, its server listing playing; its services and what it heard. */
async function openSheet(
  playing: readonly DevicePlaying[],
  answers: Answers = {},
  takenOver?: { readonly sessionId: number; readonly deviceName?: string },
): Promise<{ readonly heard: Heard[]; readonly services: Services }> {
  const heard: Heard[] = [];
  const services = servedBy(
    { ...theSheetsDevices, "GET /me/playing": [200, { devices: playing }], ...answers },
    heard,
    "token",
  );
  mounted = await mount(
    withServices(
      <MeContext value={signedIn}>
        <SessionSheet section="playingOn" takenOver={takenOver} onClose={() => undefined} />
      </MeContext>,
      services,
    ),
  );
  return { heard, services };
}

/** The row of the device named name under Playing, a button for any other than this one. */
function rowOf(name: string): HTMLElement | undefined {
  return [...document.body.querySelectorAll<HTMLElement>("button.session-playing__row")].find(
    (each) => each.querySelector(".session-playing__device")?.textContent === name,
  );
}

function rows(): string[] {
  return [...document.body.querySelectorAll(".session-playing__device")].map(
    (each) => each.textContent,
  );
}

it("lists this device first, then each other one with a film open, named with where it plays (D872 §1)", async () => {
  await openSheet([mac, here, tablet]);
  await settleUntil(() => rows().length > 0);
  expect(rows()).toEqual(["This device on Chromecast 2", "Mac-Chrome on Attic TV", "Tablet"]);
  expect(document.body.querySelector("button.session-playing__row")?.textContent).toContain(
    "Mac-Chrome",
  );
  expect(document.body.querySelectorAll("button.session-playing__row")).toHaveLength(2);
});

it("opens another device's facts on its press, and Take over resumes its film here, where it stood at the move (D872 §2, §3)", async () => {
  const { heard, services } = await openSheet([here, tablet], {
    "POST /together/13/host-here": [
      200,
      { sessionId: 13, membershipCredential: "taken", positionMs: 1_210_000 },
    ],
  });
  await settleUntil(() => rowOf("Tablet") !== undefined);
  await click(rowOf("Tablet"));
  expect(document.body.textContent).toContain("Paused");
  expect(document.body.textContent).toContain("Its own screen");
  await click(buttonWithText(document.body, "Take over"));
  await settleUntil(() => services.navigation.route().screen === "play");
  expect(heard.map((each) => each.methodAndPath)).toContain("POST /together/13/host-here");
  expect(services.navigation.route()).toMatchObject({
    screen: "play",
    fileId: 5,
    itemId: 50,
    start: { kind: "at", positionMs: 1_210_000 }, // the list's 1_200_000 played on since it was read
  });
});

it("warns before taking over a film on a receiver this device cannot reach, and Play here instead resumes it here (D872 §4)", async () => {
  const beyond: DevicePlaying = {
    ...mac,
    receiver: { kind: "orpheum", name: "Attic TV", isReachable: false },
  };
  const { heard, services } = await openSheet([beyond], {
    "POST /together/12/host-here": [200, { sessionId: 12, membershipCredential: "taken" }],
  });
  await settleUntil(() => rowOf("Mac-Chrome on Attic TV") !== undefined);
  await click(rowOf("Mac-Chrome on Attic TV"));
  await click(buttonWithText(document.body, "Take over"));
  expect(document.body.textContent).toContain("This device can't reach Attic TV");
  expect(heard.map((each) => each.methodAndPath)).not.toContain("POST /together/12/host-here");
  await click(buttonWithText(document.body, "Play here instead"));
  await settleUntil(() => services.navigation.route().screen === "play");
  expect(heard.map((each) => each.methodAndPath)).toContain("POST /together/12/host-here");
});

it("says on the device taken from which device took over its film, with Take back, which resumes it where it stood at the move (D872 §5)", async () => {
  const { heard, services } = await openSheet(
    [{ ...tablet, deviceId: 2, deviceName: "Mac-Chrome", sessionId: 12 }],
    {
      "POST /together/12/host-here": [
        200,
        { sessionId: 12, membershipCredential: "back", positionMs: 1_210_000 },
      ],
    },
    { sessionId: 12, deviceName: "Mac-Chrome" },
  );
  await settleUntil(() => buttonWithText(document.body, "Take back") !== undefined);
  expect(document.body.textContent).toContain("Mac-Chrome took over your film");
  await click(buttonWithText(document.body, "Take back"));
  await settleUntil(() => services.navigation.route().screen === "play");
  expect(heard.map((each) => each.methodAndPath)).toContain("POST /together/12/host-here");
  expect(services.navigation.route()).toMatchObject({
    start: { kind: "at", positionMs: 1_210_000 },
  });
});

it("hosts here again the Watch Together session Take back takes back, noted no more as hosted elsewhere (staging, 2026-12-27)", async () => {
  keepHeldHere(browserStorage(), { sessionId: 12, credential: "held" });
  const { heard, services } = await openSheet(
    [{ ...tablet, deviceId: 2, deviceName: "Mac-Chrome", sessionId: 12 }],
    {
      "POST /together/12/host-here": [
        200,
        { sessionId: 12, membershipCredential: "held", positionMs: 1_210_000 },
      ],
    },
    { sessionId: 12, deviceName: "Mac-Chrome" },
  );
  // As the move away noted it (staysAsTheSessionMoves), once the mount has forgotten every session.
  noteHostedElsewhere({ sessionId: 12, deviceName: "Mac-Chrome", isTakenFrom: true });
  await settleUntil(() => buttonWithText(document.body, "Take back") !== undefined);
  await click(buttonWithText(document.body, "Take back"));
  await settleUntil(() => services.navigation.route().screen === "play");
  const asked = heard.find((each) => each.methodAndPath === "POST /together/12/host-here");
  expect(asked?.body).toEqual({ heldCredential: "held" });
  expect(readMembership(tabStorage(), "host")).toMatchObject({ sessionId: 12, credential: "held" });
  expect(readHostedElsewhere()).toBeUndefined();
  expect(heldHere(browserStorage(), 12)).toBeUndefined();
});
