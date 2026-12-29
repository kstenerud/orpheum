// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

/**
 * The sheet's Local devices (D875; plans/local-devices.md §1–§6; local-devices-list.tsx,
 * local-device-details.tsx): the person's devices on this network, this one first, then those with
 * a film, then the idle ones; a row's press opening its details in the sheet's place; their buttons
 * moving a film, casting or ending a cast, asking first where another film would stop; and the
 * dialog on the device taken from (D872 §5).
 */

import "./i18n.ts";
import { act } from "react";
import { afterEach, expect, it, vi } from "vitest";

import type { CastSending } from "@orpheum/sdk/live-messages";

import { browserStorage, tabStorage } from "./browser-storage.ts";
import { emptyDeviceFilm, putDeviceFilm } from "./device-film.ts";
import { LiveProvider } from "./live.tsx";
import type { LocalDevice } from "./my-playing.ts";
import { resumes, type Route } from "./router.ts";
import { sessionAirPlayGrants } from "./airplay.ts";
import { offerAirPlayHere } from "./airplay-here.ts";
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
  refusal,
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
  readonly canCastTo?: boolean;
}

/** An idle device, with no film open, as GET /me/local-devices lists it. */
function idle(deviceId: number, name: string, canCastTo: boolean): LocalDevice {
  return {
    deviceId,
    name,
    kind: "orpheum",
    isThisDevice: false,
    lastSeenAtMs: 1_790_000_000_000,
    canCastTo,
  };
}

/** The devices rows are, as GET /me/local-devices lists them. */
function listedOf(rows: readonly Row[]): LocalDevice[] {
  return rows.map(({ deviceId, deviceName, isThisDevice, receiver, canCastTo, ...film }) => ({
    deviceId,
    name: deviceName,
    kind: "orpheum",
    isThisDevice,
    lastSeenAtMs: 1_790_000_000_000,
    canCastTo: canCastTo ?? false,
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
    /** Idle devices listed after those playing. */
    readonly idle?: readonly LocalDevice[];
    /** The page under the sheet; none: home. */
    readonly route?: Route;
    /** Told as the sheet closes. */
    readonly onClose?: () => void;
  } = {},
): Promise<{
  readonly heard: Heard[];
  readonly services: Services;
  readonly live: ReturnType<typeof fakeTogetherServer>;
}> {
  const heard: Heard[] = [];
  const services = servedBy(
    {
      ...theSheetsDevices,
      "GET /me/local-devices": [200, { devices: [...listedOf(playing), ...(given.idle ?? [])] }],
      // Read for the session of a cast this device sends, where its receiver may wait for OK.
      "GET /me/casts": [200, { casts: [] }],
      ...answers,
    },
    heard,
    "token",
  );
  if (given.route !== undefined) {
    services.navigation.go(given.route);
  }
  const live = fakeTogetherServer();
  mounted = await mount(
    withServices(
      <LiveProvider>
        <MeContext value={signedIn}>
          <SessionSheet
            section="playingOn"
            takenOver={given.takenOver}
            onClose={given.onClose ?? (() => undefined)}
          />
        </MeContext>
      </LiveProvider>,
      { ...services, openTogetherSocket: live.openSocket, ...given.more?.(services) },
    ),
  );
  await live.accept();
  await live.say({ type: "welcome" });
  if (given.sending !== undefined) {
    await live.say({ type: "sending", sending: given.sending });
  }
  return { heard, services, live };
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

/** A row's name as drawn, without its kind's name, which a screen reader alone is told. */
function nameOf(row: Element): string | null | undefined {
  return row.querySelector(".local-devices__name")?.lastChild?.textContent;
}

/** The row of the device named name under Local devices, where it is a button. */
function rowOf(name: string): HTMLElement | undefined {
  return [...document.body.querySelectorAll<HTMLElement>("button.local-devices__row")].find(
    (each) => nameOf(each) === name,
  );
}

/** The rows' names in their order. */
function rows(): (string | null | undefined)[] {
  return [...document.body.querySelectorAll(".local-devices__row")].map(nameOf);
}

/** The button of details named label, its lines under it. */
function detailsButton(label: string): HTMLElement | undefined {
  return [...document.body.querySelectorAll<HTMLElement>(".local-details__button")].find(
    (each) => each.querySelector(".local-details__label")?.textContent === label,
  );
}

/** The card of details named, as a screen reader finds it, by its device's name. */
function cardOf(name: string): HTMLElement | undefined {
  return [...document.body.querySelectorAll<HTMLElement>("section.local-details__card")].find(
    (each) => each.getAttribute("aria-label") === name,
  );
}

/** The labels of the buttons in the card named. */
function buttonsIn(name: string): (string | null | undefined)[] {
  return [...(cardOf(name)?.querySelectorAll(".local-details__label") ?? [])].map(
    (each) => each.textContent,
  );
}

/** The device named name's details, opened by its row's press. */
async function openDetails(name: string): Promise<void> {
  await settleUntil(() => rowOf(name) !== undefined);
  await click(rowOf(name));
}

it("lists this device first, then each other one with a film, then the idle ones, each a button only where its details offer something (§1)", async () => {
  await openSheet(
    [mac, here, tablet],
    {},
    { idle: [idle(4, "Kitchen TV", true), idle(5, "Den", false)] },
  );
  await settleUntil(() => rows().length > 1);
  expect(rows()).toEqual(["This device", "Mac-Chrome", "Tablet", "Kitchen TV", "Den"]);
  expect(document.body.textContent).toContain("Local devices");
  expect(document.body.textContent).toContain("Playing on Attic TV");
  expect(rowOf("Kitchen TV")).toBeDefined(); // Cast to
  expect(rowOf("Den")).toBeUndefined(); // nothing to offer: no film, no cast taken now
  expect(document.body.querySelector(".local-devices__kind-name")?.textContent).toBe("Orpheum app");
});

it("sets this device's row apart from the others, a button while it casts and plain while it plays here (§10)", async () => {
  const marked = (): { readonly name: string | null | undefined; readonly tag: string }[] =>
    [...document.body.querySelectorAll(".local-devices__row--this-device")].map((row) => ({
      name: nameOf(row),
      tag: row.tagName,
    }));
  await openSheet([here, mac], {}, { sending: sendingHere });
  await settleUntil(() => rows().length > 1 && rowOf("This device") !== undefined);
  expect(marked()).toEqual([{ name: "This device", tag: "BUTTON" }]);
  mounted?.unmount();

  await openSheet([{ ...here, receiver: undefined }, mac]);
  await settleUntil(() => rows().length > 1);
  expect(marked()).toEqual([{ name: "This device", tag: "DIV" }]);
});

// The owner, 2026-12-29: a fresh load showed This device with no film while the bar showed the one it
// last played; they agree, Idle, unless the bar's × took it out.
it("shows on this device's row the film the bar shows it last played, Idle, and none once the bar's × took it out", async () => {
  putDeviceFilm({ fileId: 3, itemId: 10, playCountAtStart: 0 });
  const title = {
    "GET /items/10": [
      200,
      {
        id: 10,
        kind: "film",
        name: "Sintel",
        art: {},
        extras: null,
        identificationState: "identified",
        runtimeMs: 1_000_000,
        versions: [{ id: 1, files: [{ id: 3, streams: null, resumePositionMs: 500_000 }] }],
      },
    ],
  } satisfies Answers;
  const thisRow = (): Element | undefined =>
    [...document.body.querySelectorAll(".local-devices__row")].find(
      (row) => nameOf(row) === "This device",
    );
  await openSheet([mac], title);
  await settleUntil(() => thisRow()?.querySelector(".local-devices__title") !== null);
  expect(thisRow()?.querySelector(".local-devices__title")?.textContent).toBe("Sintel");
  expect(thisRow()?.textContent).toContain("Idle");
  await act(async () => {
    emptyDeviceFilm(3);
    await Promise.resolve();
  });
  await settleUntil(() => thisRow()?.querySelector(".local-devices__title") === null);
  expect(thisRow()?.textContent).toContain("Idle");
});

it("says how another device shows up where none is listed (§1.4)", async () => {
  await openSheet([here]);
  await settleUntil(() => rows().length > 0);
  expect(document.body.textContent).toContain(
    "Any device on this network that has Orpheum open and is signed in as you will show up here.",
  );
});

it("opens another device's details in the sheet's place on its press, Back going back to the list (§2)", async () => {
  await openSheet([here, tablet]);
  await openDetails("Tablet");
  expect(
    [...document.body.querySelectorAll("section.local-details__card")].map((each) =>
      each.getAttribute("aria-label"),
    ),
  ).toEqual(["Tablet", "This device"]);
  expect(cardOf("Tablet")?.querySelector("h2")?.textContent).toContain("Tablet");
  expect(cardOf("Tablet")?.textContent).toContain("20:00 / 1:40:00 · Paused");
  expect(document.body.textContent).not.toContain("Watching with");
  await click(buttonWithText(document.body, "Back"));
  await settleUntil(() => rowOf("Tablet") !== undefined);
});

it("moves another device's film here without asking where nothing plays here, from where it stood at the move (§4, §5)", async () => {
  const { heard, services } = await openSheet([tablet], {
    "POST /together/13/host-here": [
      200,
      { sessionId: 13, membershipCredential: "taken", positionMs: 1_210_000, isPaused: true },
    ],
  });
  await openDetails("Tablet");
  expect(detailsButton("Take over cast")).toBeUndefined(); // it casts to nothing
  await click(detailsButton("Move here"));
  await settleUntil(() => services.navigation.route().screen === "play");
  const moved = heard.find((each) => each.methodAndPath === "POST /together/13/host-here");
  expect(moved === undefined ? undefined : bodyField(moved, "move")).toBe("moveHere");
  expect(services.navigation.route()).toMatchObject({
    screen: "play",
    fileId: 5,
    itemId: 50,
    start: { kind: "at", positionMs: 1_210_000 },
    isPaused: true,
  });
});

it("asks before Move here where this device's own film would stop, and moves only at its answer (§5)", async () => {
  const { heard, services } = await openSheet([here, tablet], {
    "POST /together/13/host-here": [
      200,
      { sessionId: 13, membershipCredential: "taken", positionMs: 1_210_000 },
    ],
  });
  await openDetails("Tablet");
  await click(detailsButton("Move here"));
  expect(document.body.textContent).toContain("Move Film 5 here?");
  expect(heard.map((each) => each.methodAndPath)).not.toContain("POST /together/13/host-here");
  await click(buttonWithText(document.body, "Cancel"));
  expect(detailsButton("Move here")).toBeDefined(); // back to the details
  await click(detailsButton("Move here"));
  await click(buttonWithText(document.body, "Move here"));
  await settleUntil(() => services.navigation.route().screen === "play");
  const moved = heard.find((each) => each.methodAndPath === "POST /together/13/host-here");
  // what the press was shown: the tablet's film on its own screen, and this device's cast (D875 §5)
  expect(moved === undefined ? undefined : bodyField(moved, "shown")).toEqual({
    fileId: 5,
    myCastId: 9,
  });
  expect(services.navigation.route()).not.toHaveProperty("isPaused"); // it played, so it plays here
});

it("offers Take over cast only where the other device's cast can follow, and Move here always (§3)", async () => {
  const beyond: Row = {
    ...mac,
    receiver: { kind: "orpheum", name: "Attic TV", castId: 21, canFollow: false },
  };
  await openSheet([beyond]);
  await openDetails("Mac-Chrome");
  expect(detailsButton("Take over cast")).toBeUndefined();
  expect(detailsButton("Move here")).toBeDefined();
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
  await openDetails("Mac-Chrome");
  await click(detailsButton(canFollow ? "Take over cast" : "Move here"));
  await settleUntil(() => opened.services.navigation.route().screen === "play");
  return opened;
}

// The owner, 2026-12-27 (D873 §2): a cast that cannot follow ends at Move here, and this device
// plays the film; Take over had opened Chrome's picker instead, to cast it again.
it("plays here, from where it stood at the move, a film moved from a Google Cast cast that cannot follow, its cast offered again (D873 §2)", async () => {
  const { heard, services } = await openOnTheTv(false, {
    castAgain: { kind: "googleCast", receiverName: "Living room TV" },
  });
  expect(services.navigation.route()).toMatchObject({
    start: { kind: "at", positionMs: 1_210_000 },
  });
  expect(heard.map((each) => each.methodAndPath)).not.toContain("POST /me/casts");
  expect(takeBackCast(12)).toBe("Living room TV"); // the Play page's offer to cast it again
});

it("goes on sending a Google Cast cast that follows at Take over cast, resuming it there (D871 §6)", async () => {
  const { heard, services } = await openOnTheTv(true, { isCastFollowing: true });
  expect(services.navigation.route()).toMatchObject({ start: resumes });
  expect(heard.map((each) => each.methodAndPath)).not.toContain("POST /me/casts");
  expect(takeBackCast(12)).toBeUndefined();
});

it.each([
  ["Take over cast", "Take over cast", "takeOverCast"],
  ["Move to Chromecast 2", "Move", "moveTo"],
] as const)(
  "offers, where this device casts too, %s, asked first as its own film would stop (D874 §7, §5)",
  async (button, confirm, move) => {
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
    await openDetails("Mac-Chrome");
    expect(detailsButton("Take over cast")).toBeDefined();
    expect(detailsButton("Move here")).toBeDefined();
    expect(detailsButton("Move to Chromecast 2")).toBeDefined();
    await click(detailsButton(button));
    await click(buttonWithText(document.body, confirm));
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

it("offers a seat another device holds no move (§1.6)", async () => {
  const seat: Row = { ...tablet, deviceName: "Mac-Chrome", sessionId: 12, isSeat: true };
  await openSheet([seat]);
  await settleUntil(() => rows().length > 1);
  expect(rowOf("Mac-Chrome")).toBeUndefined();
});

it("casts to a device the core says can take a cast now, its asking said in the list (§3, D875 §7)", async () => {
  const { heard } = await openSheet(
    [],
    {
      "POST /me/casts": [201, { castId: 9, isSender: true, membershipCredential: "sender" }],
    },
    { idle: [idle(4, "Kitchen TV", true)] },
  );
  await openDetails("Kitchen TV");
  expect(cardOf("Kitchen TV")?.querySelector(".local-devices__state")?.textContent).toBe("Idle");
  await click(detailsButton("Cast to Kitchen TV"));
  await settleUntil(() => heard.some((each) => each.methodAndPath === "POST /me/casts"));
  expect(heard.find((each) => each.methodAndPath === "POST /me/casts")?.body).toEqual({
    toDeviceId: 4,
  });
  await settleUntil(() => document.body.textContent.includes("Asking Kitchen TV…"));
  expect(rowOf("Kitchen TV")).toBeDefined(); // the list, back in details' place
});

// The owner's Chromecast, 2026-12-28: it took the cast at once, and the sheet still said Asking.
it("says no asking once the receiver took the cast, the sheet still open (§3)", async () => {
  const { live } = await openSheet(
    [],
    { "POST /me/casts": [201, { castId: 9, isSender: true, membershipCredential: "sender" }] },
    { idle: [idle(4, "Kitchen TV", true)] },
  );
  await openDetails("Kitchen TV");
  await click(detailsButton("Cast to Kitchen TV"));
  await settleUntil(() => document.body.textContent.includes("Asking Kitchen TV…"));
  const taken: CastSending = { ...sendingHere, receiverDeviceId: 4, receiverName: "Kitchen TV" };
  await live.say({ type: "sending", sending: taken });
  await settleUntil(() => !document.body.textContent.includes("Asking Kitchen TV…"));
  expect(buttonWithText(document.body, "Cancel casting request")).toBeUndefined();
});

it("lists no row for the device this one casts to, and asks before This device's Stop casting where the receiver plays its film, ending the cast at its answer (§1, §3, §5)", async () => {
  const tv: Row = { ...tablet, deviceId: 7, deviceName: "Chromecast 2", sessionId: 14 };
  const { heard } = await openSheet(
    [tv],
    { "POST /me/casts/9/end": [200, { positionMs: 0, isPlaying: false }] },
    { sending: sendingHere },
  );
  await settleUntil(() => rows().length > 0);
  expect(rows()).toEqual(["This device"]); // the cast's own receiver has no row of its own
  await openDetails("This device");
  await click(detailsButton("Stop casting"));
  expect(heard.map((each) => each.methodAndPath)).not.toContain("POST /me/casts/9/end");
  await click(buttonWithText(document.body, "Stop casting"));
  await settleUntil(() => heard.some((each) => each.methodAndPath === "POST /me/casts/9/end"));
  expect(heard.find((each) => each.methodAndPath === "POST /me/casts/9/end")?.body).toEqual({
    reason: "stopped",
  });
});

// One file's bytes filed as a film and as an episode play as the title they were opened from
// (B0 question 20): a cast started from it plays the Play page's file as its route's title.
it("casts the Play page's film as the title it was opened from", async () => {
  const { heard } = await openSheet(
    [],
    { "POST /me/casts": [201, { castId: 9, isSender: true, membershipCredential: "sender" }] },
    {
      idle: [idle(4, "Kitchen TV", true)],
      route: { screen: "play", fileId: 4, itemId: 40, start: resumes },
    },
  );
  await openDetails("Kitchen TV");
  await click(detailsButton("Cast to Kitchen TV"));
  await settleUntil(() => heard.some((each) => each.methodAndPath === "POST /me/casts"));
  expect(heard.find((each) => each.methodAndPath === "POST /me/casts")?.body).toMatchObject({
    toDeviceId: 4,
    fileId: 4,
    itemId: 40,
  });
});

/** AirPlay offered here, its starts noted in started; takes it back as called. */
function airPlayOffered(started: string[] = []): () => void {
  return offerAirPlayHere({
    mediaToken: "media",
    grants: sessionAirPlayGrants,
    isPlaying: () => false,
    start: (url) => {
      started.push(url);
    },
    showControls: () => undefined,
  });
}

const airPlayGrant: Answers = {
  "POST /airplay/grants": [
    201,
    { masterPath: "/g/master.m3u8", expiresAtMs: Date.UTC(2026, 10, 14, 12, 0) },
  ],
};

it("closes the sheet as the film goes to AirPlay from it (D473)", async () => {
  const started: string[] = [];
  const unoffer = airPlayOffered(started);
  const onClose = vi.fn();
  try {
    await openSheet([], airPlayGrant, {
      route: { screen: "play", fileId: 4, start: resumes },
      onClose,
    });
    await settleUntil(() => buttonWithText(document.body, "Find AirPlay…") !== undefined);
    await click(buttonWithText(document.body, "Find AirPlay…"));
    expect(started).toHaveLength(1);
    expect(onClose).toHaveBeenCalledOnce();
  } finally {
    unoffer();
  }
});

it("draws the search buttons in the list's own place, on the rows' ground (§10)", async () => {
  const unoffer = airPlayOffered();
  try {
    await openSheet([], airPlayGrant, { route: { screen: "play", fileId: 4, start: resumes } });
    await settleUntil(() => buttonWithText(document.body, "Find AirPlay…") !== undefined);
    expect(
      buttonWithText(document.body, "Find AirPlay…")?.closest(".local-devices__search"),
    ).not.toBeNull();
  } finally {
    unoffer();
  }
});

it("offers no AirPlay while a device plays this one's cast, one cast at a time (D523 §7)", async () => {
  const unoffer = airPlayOffered();
  try {
    await openSheet([], airPlayGrant, { route: { screen: "play", fileId: 4, start: resumes } });
    await settleUntil(() => buttonWithText(document.body, "Find AirPlay…") !== undefined);
    mounted?.unmount();
    await openSheet([], airPlayGrant, {
      route: { screen: "play", fileId: 4, start: resumes },
      sending: sendingHere,
    });
    await settleUntil(() => rows().length > 0);
    expect(document.body.textContent).not.toContain("AirPlay");
  } finally {
    unoffer();
  }
});

/** Stop casting confirmed in This device's details while it casts to a Chromecast, its end answered as given. */
async function stopConfirmed(end: Answers[string]): Promise<Heard[]> {
  const tv: Row = { ...tablet, deviceId: 7, deviceName: "Chromecast 2", sessionId: 14 };
  const { heard } = await openSheet(
    [tv],
    { "POST /me/casts/9/end": end },
    { sending: sendingHere },
  );
  await openDetails("This device");
  await click(detailsButton("Stop casting"));
  await click(buttonWithText(document.body, "Stop casting"));
  await settleUntil(() => heard.some((each) => each.methodAndPath === "POST /me/casts/9/end"));
  return heard;
}

// Principles §28: its Stop hid a failure, the cast going on while the person took it for stopped.
it("stops casting, tried once more where the first try fails", async () => {
  const heard = await stopConfirmed([
    refusal(503, "unavailable"),
    [200, { positionMs: 0, isPlaying: false }],
  ]);
  await settleUntil(
    () => heard.filter((each) => each.methodAndPath === "POST /me/casts/9/end").length === 2,
  );
  expect(document.querySelector("[role=alert]")).toBeNull();
});

it("says why Stop casting failed where both tries do, to try again", async () => {
  await stopConfirmed([refusal(503, "unavailable"), refusal(503, "unavailable")]);
  await settleUntil(() => document.querySelector("[role=alert]") !== null);
  expect(detailsButton("Stop casting")).toBeDefined();
});

// The owner, 2026-12-28: cast to a Chromecast, which no list names, This device's row showed "No
// poster" for the film it casts. The cast's own word names its poster (D876).
it("draws the film this device casts by the poster the cast names, its receiver listed nowhere", async () => {
  await openSheet([], {}, { sending: { ...sendingHere, posterSha256: "ab5" } });
  const poster = (): Element | null => document.querySelector(".local-devices__row img");
  await settleUntil(() => poster() !== null);
  expect(poster()?.getAttribute("src")).toContain("/bytes/art/ab5/");
});

// The owner, 2026-12-28: a paused film cast to a Chromecast, which no list names, showed Playing on the
// device casting it, and Paused on another device, which reads the core's entry for it.
it("says this device's cast film is paused where the core lists it so, its Chromecast listed nowhere", async () => {
  await openSheet([{ ...here, isPlaying: false }], {}, { sending: sendingHere });
  const state = (): string | null | undefined =>
    document.querySelector(".local-devices__row--this-device .local-devices__state")?.textContent;
  await settleUntil(() => state()?.includes("Paused") === true);
  expect(state()).toBe("Paused on Chromecast 2");
});

it("puts Cast to in this device's card and the rest in the device's, this device's saying its film and State as its row does, with the time (§2, §10)", async () => {
  const listedHere: Row = { ...here, isPlaying: false };
  await openSheet([listedHere, { ...mac, canCastTo: true }], {}, { sending: sendingHere });
  await settleUntil(() => rowOf("Mac-Chrome") !== undefined);
  const thisRow = document.body.querySelector(".local-devices__row--this-device");
  const said = (part: string): string | null | undefined =>
    thisRow?.querySelector(`.local-devices__${part}`)?.textContent;
  const title = said("title");
  const state = said("state") ?? "";
  expect(state).toBe("Paused on Chromecast 2");
  await openDetails("Mac-Chrome");
  expect(buttonsIn("Mac-Chrome")).toEqual(["Take over cast", "Move here", "Move to Chromecast 2"]);
  expect(buttonsIn("This device")).toEqual(["Cast to Mac-Chrome"]);
  const card = cardOf("This device");
  expect(card?.querySelector("h3")?.textContent).toContain("This device");
  expect(card?.querySelector(".local-devices__title")?.textContent).toBe(title);
  expect(card?.querySelector(".local-devices__state")?.textContent).toBe(
    `20:00 / 1:40:00 · ${state}`,
  );
  expect(card?.querySelector(".local-devices__link")?.textContent).toBe("on Chromecast 2");
});
