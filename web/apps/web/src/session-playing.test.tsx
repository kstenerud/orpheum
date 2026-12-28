// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

/**
 * The sheet's Playing and Take over (D872 §1–§5, session-playing.tsx): the person's devices with a
 * film open listed, this one first; another's press opening its facts; Take over resuming its film
 * here, warning first where this device cannot reach its receiver; and the dialog on the device
 * taken from.
 */

import "./i18n.ts";
import { afterEach, expect, it, vi } from "vitest";

import type { CastSending } from "@orpheum/sdk/live-messages";

import { browserStorage, tabStorage } from "./browser-storage.ts";
import { LiveProvider } from "./live.tsx";
import type { LocalDevice } from "./my-playing.ts";
import { resumes } from "./router.ts";
import { noteHostedElsewhere, readHostedElsewhere } from "./session-store.ts";
import { chromeHints, givenCastSdk, givenHints, grant } from "./test-google-cast.ts";
import { forgetCastTakenFrom, takeBackCast } from "./together-cast-back.ts";
import { heldHere, keepHeldHere, readMembership } from "./together-storage.ts";
import { SessionSheet } from "./session-sheet.tsx";
import { MeContext } from "./signed-in-me.ts";
import {
  bodyField,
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
import { fakeTogetherServer, theSheetsDevices } from "./test-together.ts";
import type { Services } from "./services.ts";

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
  window.sessionStorage.clear();
  window.localStorage.clear();
  vi.unstubAllGlobals();
  givenHints(undefined);
  forgetCastTakenFrom();
});

const film = {
  fileId: 5,
  itemId: 50,
  filmName: "Film 5",
  durationMs: 6_000_000,
  positionMs: 1_200_000,
  isPlaying: true,
  isSeat: false,
} as const;

/** A device with a film open as these tests list it, which listedOf makes the server's answer of. */
interface Row {
  readonly deviceId: number;
  readonly deviceName: string;
  readonly isThisDevice: boolean;
  readonly sessionId: number;
  readonly fileId: number;
  readonly itemId: number;
  readonly filmName: string;
  readonly durationMs: number;
  readonly positionMs: number;
  readonly isPlaying: boolean;
  readonly isSeat: boolean;
  readonly receiver?: LocalDevice["receiver"];
}

/** The devices rows are, as GET /me/local-devices lists them. */
function listedOf(rows: readonly Row[]): LocalDevice[] {
  return rows.map(({ deviceId, deviceName, isThisDevice, receiver, ...film }) => ({
    deviceId,
    name: deviceName,
    kind: "orpheum",
    isThisDevice,
    lastSeenAtMs: 1_790_000_000_000,
    canCastTo: false,
    film,
    ...(receiver === undefined ? {} : { receiver }),
  }));
}

const here: Row = {
  ...film,
  deviceId: 1,
  deviceName: "Phone-Firefox",
  isThisDevice: true,
  sessionId: 11,
  receiver: { kind: "googleCast", name: "Chromecast 2", castId: 9, canFollow: false },
};
const mac: Row = {
  ...film,
  deviceId: 2,
  deviceName: "Mac-Chrome",
  isThisDevice: false,
  sessionId: 12,
  receiver: { kind: "orpheum", name: "Attic TV", castId: 21, canFollow: true },
};
const tablet: Row = {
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
  playing: readonly Row[],
  answers: Answers = {},
  given: {
    readonly takenOver?: { readonly sessionId: number; readonly deviceName?: string };
    /** More of the page's services, as a Google Cast one's, made from the served ones. */
    readonly more?: (services: Services) => Partial<Services>;
    /** The cast this device sends, as its live connection says it; none: it sends none. */
    readonly sending?: CastSending;
  } = {},
): Promise<{ readonly heard: Heard[]; readonly services: Services }> {
  const heard: Heard[] = [];
  const services = servedBy(
    {
      ...theSheetsDevices,
      "GET /me/local-devices": [200, { devices: listedOf(playing) }],
      ...answers,
    },
    heard,
    "token",
  );
  const live = fakeTogetherServer();
  mounted = await mount(
    withServices(
      <LiveProvider>
        <MeContext value={signedIn}>
          <SessionSheet section="playingOn" takenOver={given.takenOver} onClose={() => undefined} />
        </MeContext>
      </LiveProvider>,
      { ...services, openTogetherSocket: live.openSocket, ...given.more?.(services) },
    ),
  );
  await live.accept();
  if (given.sending !== undefined) {
    await live.say({ type: "sending", sending: given.sending });
  }
  return { heard, services };
}

/** The cast this device sends, to its own Chromecast, which said Use. */
const sendingHere: CastSending = {
  castId: 9,
  receiverDeviceId: 7,
  receiverName: "Chromecast 2",
  fileId: 5,
  itemName: "Film 5",
  durationMs: 0,
  isAccepted: true,
  isGuestReceiver: true,
};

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
  const moved = heard.find((each) => each.methodAndPath === "POST /together/13/host-here");
  // what the press was shown: the tablet's film on its own screen, and this device's cast (D875 §5)
  expect(moved === undefined ? undefined : bodyField(moved, "shown")).toEqual({
    fileId: 5,
    myCastId: 9,
  });
  expect(services.navigation.route()).toMatchObject({
    screen: "play",
    fileId: 5,
    itemId: 50,
    start: { kind: "at", positionMs: 1_210_000 }, // the list's 1_200_000 played on since it was read
  });
  expect(services.navigation.route()).not.toHaveProperty("isPaused"); // it played, so it plays here
});

it("takes on a film that stood paused at the move, waiting paused here where it stood (D874 §6)", async () => {
  const { services } = await openSheet([here, tablet], {
    "POST /together/13/host-here": [
      200,
      { sessionId: 13, membershipCredential: "taken", positionMs: 1_200_000, isPaused: true },
    ],
  });
  await settleUntil(() => rowOf("Tablet") !== undefined);
  await click(rowOf("Tablet"));
  await click(buttonWithText(document.body, "Take over"));
  await settleUntil(() => services.navigation.route().screen === "play");
  expect(services.navigation.route()).toMatchObject({
    start: { kind: "at", positionMs: 1_200_000 },
    isPaused: true,
  });
});

it("warns before taking over a film on a receiver this device cannot reach, and Play here instead resumes it here (D872 §4)", async () => {
  const beyond: Row = {
    ...mac,
    receiver: { kind: "orpheum", name: "Attic TV", castId: 21, canFollow: false },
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
    { takenOver: { sessionId: 12, deviceName: "Mac-Chrome" } },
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

it("says, where the device that took over is on another network and so not listed, which took over, with OK alone (D874 §9)", async () => {
  await openSheet([], {}, { takenOver: { sessionId: 12, deviceName: "Mac-Chrome" } });
  await settleUntil(() => buttonWithText(document.body, "OK") !== undefined);
  expect(document.body.textContent).toContain("Mac-Chrome took over your film");
  expect(buttonWithText(document.body, "Take back")).toBeUndefined();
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
    { takenOver: { sessionId: 12, deviceName: "Mac-Chrome" } },
  );
  // As the move away noted it (staysAsTheSessionMoves), once the mount has forgotten every session.
  noteHostedElsewhere({ sessionId: 12, deviceName: "Mac-Chrome", isTakenFrom: true });
  await settleUntil(() => buttonWithText(document.body, "Take back") !== undefined);
  await click(buttonWithText(document.body, "Take back"));
  await settleUntil(() => services.navigation.route().screen === "play");
  const asked = heard.find((each) => each.methodAndPath === "POST /together/12/host-here");
  expect(asked?.body).toEqual({ heldCredential: "held", move: "moveHere", shown: { fileId: 5 } });
  expect(readMembership(tabStorage(), "host")).toMatchObject({ sessionId: 12, credential: "held" });
  expect(readHostedElsewhere()).toBeUndefined();
  expect(heldHere(browserStorage(), 12)).toBeUndefined();
});

/** The sheet open on a film the Mac casts to a Google Cast device, from a page that casts to one. */
async function openOnTheTv(
  canFollow: boolean,
  moved: Record<string, unknown>,
): Promise<{ readonly heard: Heard[]; readonly services: Services }> {
  givenHints(chromeHints);
  givenCastSdk(vi.stubGlobal);
  const onTheTv: Row = {
    ...mac,
    receiver: { kind: "googleCast", name: "Living room TV", castId: 21, canFollow },
  };
  const opened = await openSheet(
    [onTheTv],
    {
      "POST /together/12/host-here": [
        200,
        { sessionId: 12, membershipCredential: "taken", positionMs: 1_210_000, ...moved },
      ],
    },
    {
      more: (services) => ({
        session: { ...services.session, locator: () => "locator-1" },
        castReceiverAppId: "ABCD1234",
        askGuestCastGrant: () => Promise.resolve(grant),
        throughDiscovery: {
          clientApi: "https://discovery.example/api",
          coreId: "core-1",
          fingerprint: "fp-1",
        },
      }),
    },
  );
  await settleUntil(() => rowOf("Mac-Chrome on Living room TV") !== undefined);
  await click(rowOf("Mac-Chrome on Living room TV"));
  await click(buttonWithText(document.body, "Take over"));
  await settleUntil(() => opened.services.navigation.route().screen === "play");
  return opened;
}

// The owner, 2026-12-27 (D873 §2): a cast that cannot follow ends, and the device that took over
// plays the film; Take over had opened Chrome's picker instead, to cast it again.
it("plays here, from where it stood at the move, a film taken over from a Google Cast cast that did not follow, its cast offered again (D873 §2)", async () => {
  const { heard, services } = await openOnTheTv(false, {
    castAgain: { kind: "googleCast", receiverName: "Living room TV" },
  });
  expect(services.navigation.route()).toMatchObject({
    start: { kind: "at", positionMs: 1_210_000 },
  });
  expect(heard.map((each) => each.methodAndPath)).not.toContain("POST /me/casts");
  expect(takeBackCast(12)).toBe("Living room TV"); // the Play page's offer to cast it again
});

it("goes on sending a Google Cast cast that followed the film taken over, resuming it there (D871 §6)", async () => {
  const { heard, services } = await openOnTheTv(true, { isCastFollowing: true });
  expect(services.navigation.route()).toMatchObject({ start: resumes });
  expect(heard.map((each) => each.methodAndPath)).not.toContain("POST /me/casts");
  expect(takeBackCast(12)).toBeUndefined();
});

it.each([
  ["Attic TV", "theirs", "takeOverCast"],
  ["Chromecast 2", "mine", "moveTo"],
] as const)(
  "offers, where this device casts too, to continue on either receiver: on %s keeps %s (D874 §7)",
  async (receiver, _kept, move) => {
    const { heard, services } = await openSheet(
      [here, mac],
      {
        "POST /together/12/host-here": [
          200,
          { sessionId: 12, membershipCredential: "taken", positionMs: 1_200_000 },
        ],
      },
      { sending: sendingHere },
    );
    await settleUntil(() => rowOf("Mac-Chrome on Attic TV") !== undefined);
    await click(rowOf("Mac-Chrome on Attic TV"));
    expect(buttonWithText(document.body, "Continue on Attic TV")).toBeDefined();
    expect(buttonWithText(document.body, "Continue on Chromecast 2")).toBeDefined();
    expect(document.body.textContent).not.toContain("Take over");
    await click(buttonWithText(document.body, `Continue on ${receiver}`));
    await settleUntil(() => services.navigation.route().screen === "play");
    const moved = heard.find((each) => each.methodAndPath === "POST /together/12/host-here");
    expect(moved === undefined ? undefined : bodyField(moved, "move")).toBe(move); // D875 §4, §20
    // what either press was shown: the Mac's film and cast, and this device's (D875 §5)
    expect(moved === undefined ? undefined : bodyField(moved, "shown")).toEqual({
      fileId: 5,
      castId: 21,
      myCastId: 9,
    });
  },
);

it("takes over, where this device casts and cannot reach the other's receiver, onto its own cast, unwarned (D874 §4)", async () => {
  const beyond: Row = {
    ...mac,
    receiver: { kind: "orpheum", name: "Attic TV", castId: 21, canFollow: false },
  };
  const { heard, services } = await openSheet(
    [beyond],
    { "POST /together/12/host-here": [200, { sessionId: 12, membershipCredential: "taken" }] },
    { sending: sendingHere },
  );
  await settleUntil(() => rowOf("Mac-Chrome on Attic TV") !== undefined);
  await click(rowOf("Mac-Chrome on Attic TV"));
  await click(buttonWithText(document.body, "Take over"));
  await settleUntil(() => services.navigation.route().screen === "play");
  const moved = heard.find((each) => each.methodAndPath === "POST /together/12/host-here");
  expect(moved === undefined ? undefined : bodyField(moved, "move")).toBe("moveTo"); // D875 §4
});

it("takes over a seat another device holds as a signed-in guest by the seat's move (D872 §6)", async () => {
  const seat: Row = { ...tablet, deviceName: "Mac-Chrome", sessionId: 12, isSeat: true };
  const { heard, services } = await openSheet([seat], {
    "POST /together/12/part-here": [
      200,
      { sessionId: 12, memberId: 3, membershipCredential: "seat", locator: "" },
    ],
  });
  await settleUntil(() => rowOf("Mac-Chrome") !== undefined);
  await click(rowOf("Mac-Chrome"));
  await click(buttonWithText(document.body, "Take over"));
  await settleUntil(() => services.navigation.route().screen === "play");
  expect(heard.map((each) => each.methodAndPath)).toContain("POST /together/12/part-here");
  expect(heard.map((each) => each.methodAndPath)).not.toContain("POST /together/12/host-here");
});
