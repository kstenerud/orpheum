// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

/**
 * A signed-in guest's seat (D867 §14, together-seat.tsx): another of their devices is of no use but to
 * move their place there, Move here, in a guest by link's words (D871 §10), which asks first only
 * where it ends casts; the device it was taken from says where it moved and offers it back, Take
 * back; a device receiving a cast, and a host's other devices, are untouched.
 */

import "./i18n.ts";
import { afterEach, expect, it } from "vitest";

import { App } from "./app.tsx";
import { tabStorage } from "./browser-storage.ts";
import { markReceiving } from "./cast-receiving-mark.ts";
import { createNavigation } from "./navigation.ts";
import { currentNotice, homeTold } from "./notice.ts";
import { noteHostedElsewhere } from "./session-store.ts";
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
import { fakePlace, withServices } from "./test-services.tsx";
import { liveAndSession } from "./test-together.ts";

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
  window.sessionStorage.clear();
  window.localStorage.clear();
  noteHostedElsewhere(undefined);
});

/** What the signed-in shell asks of the server besides the person's sessions. */
const shellAnswers: Answers = {
  "GET /me/devices": [200, { devices: [] }],
  "GET /libraries": [200, { libraries: [] }],
  "GET /me": [
    200,
    { id: 1, name: "partner", role: "user", isAdmin: false, rights: ["browse", "signOut"] },
  ],
  "GET /home": [200, { continueWatching: [] }],
  "GET /items": [200, { items: [], nextCursor: "" }],
  "GET /client-settings": [
    200,
    {
      screenRefreshFirstWaitSeconds: 2,
      screenRefreshLongestWaitSeconds: 30,
      screenRefreshFailedWaitSeconds: 5,
      interestSaidEverySeconds: 30,
      shouldShowDeveloperPages: false,
    },
  ],
};

/** The person's part as a guest in session 3, on their device deviceName, as GET /me/together lists it. */
function partOn(deviceName: string, castsEnding?: string[]): Answers {
  const listed = { sessionId: 3, memberId: 4, isHost: false, deviceName, castsEnding };
  return { "GET /me/together": [200, { sessions: [listed] }] };
}

/** The part taken to this device: the server's answer to Use it here. */
const takenHere: Answers = {
  "POST /together/3/part-here": [
    200,
    { sessionId: 3, memberId: 4, membershipCredential: "moved-here", locator: "here" },
  ],
};

/** Whether the app's pages are drawn: the navigation, which the seat's screen has none of. */
function isTheAppDrawn(container: HTMLElement): boolean {
  return container.querySelector(".navigation__rail") !== null;
}

it("shows only the seat on a signed-in guest's other device, naming where it is, in a guest by link's words with Sign out under it, and Move here takes it (D871 §10)", async () => {
  const heard: Heard[] = [];
  const services = servedBy(
    { ...shellAnswers, ...partOn("the Mac"), ...takenHere },
    heard,
    "token",
  );
  mounted = await mount(withServices(<App />, services));
  const { container } = mounted;
  await settleUntil(() => buttonWithText(container, "Move here") !== undefined);
  expect(container.textContent).toContain(
    "You're in this session on the Mac. Move your place here? It ends there, and you keep your name.",
  );
  expect(isTheAppDrawn(container)).toBe(false);
  expect(buttonWithText(container, "Sign out")).toBeDefined();
  await click(buttonWithText(container, "Move here"));
  expect(heard.map((each) => each.methodAndPath)).toContain("POST /together/3/part-here");
  await settleUntil(() => buttonWithText(container, "Move here") === undefined);
  expect(window.localStorage.getItem("orpheum.together.viewer")).toContain("moved-here");
});

it.each([
  [true, "takeOverCast"],
  [false, "moveHere"],
] as const)(
  "asks, where the server says this device may take the seat's cast over (%s), for the move %s (D875 §20)",
  async (canTakeOverCast, move) => {
    const heard: Heard[] = [];
    const listed = {
      sessionId: 3,
      memberId: 4,
      isHost: false,
      deviceName: "the Mac",
      canTakeOverCast,
    };
    const services = servedBy(
      { ...shellAnswers, "GET /me/together": [200, { sessions: [listed] }], ...takenHere },
      heard,
      "token",
    );
    mounted = await mount(withServices(<App />, services));
    const { container } = mounted;
    await settleUntil(() => buttonWithText(container, "Move here") !== undefined);
    await click(buttonWithText(container, "Move here"));
    const moved = heard.find((each) => each.methodAndPath === "POST /together/3/part-here");
    expect(moved?.body).toEqual({ move });
  },
);

it("asks first where taking the seat ends casts, naming each, and takes it once confirmed (D867 §7)", async () => {
  const heard: Heard[] = [];
  const services = servedBy(
    { ...shellAnswers, ...partOn("the Mac", ["the TV"]), ...takenHere },
    heard,
    "token",
  );
  mounted = await mount(withServices(<App />, services));
  const { container } = mounted;
  await settleUntil(() => buttonWithText(container, "Move here") !== undefined);
  await click(buttonWithText(container, "Move here"));
  const dialog = (): HTMLElement | null => document.querySelector("dialog[open]");
  await settleUntil(() => dialog() !== null);
  expect(dialog()?.textContent).toContain("Move your place here?");
  expect(dialog()?.textContent).toContain("Casting to the TV ends.");
  expect(heard.map((each) => each.methodAndPath)).not.toContain("POST /together/3/part-here");
  await click(buttonWithText(dialog() ?? container, "Move here"));
  expect(heard.map((each) => each.methodAndPath)).toContain("POST /together/3/part-here");
});

it("says on the device the seat was taken from where it moved, and Take back takes it back asking nothing (D867 §13, D871 §10)", async () => {
  const heard: Heard[] = [];
  const services = servedBy(
    { ...shellAnswers, ...partOn("the phone", ["the TV"]), ...takenHere },
    heard,
    "token",
  );
  noteHostedElsewhere({ sessionId: 3, deviceName: undefined, isGuest: true, isTakenFrom: true });
  mounted = await mount(withServices(<App />, services));
  const { container } = mounted;
  await settleUntil(() => container.textContent.includes("moved to the phone"));
  expect(container.textContent).toContain(
    "Your place in this session moved to the phone, so it ended here.",
  );
  await click(buttonWithText(container, "Take back"));
  expect(document.querySelector("dialog[open]")).toBeNull();
  expect(heard.map((each) => each.methodAndPath)).toContain("POST /together/3/part-here");
});

it("withdraws the moved-away pop-up where the seat's screen says it, so Take back is offered once (D871 §10)", async () => {
  const services = servedBy({ ...shellAnswers, ...partOn("the phone") }, [], "token");
  noteHostedElsewhere({ sessionId: 3, deviceName: "the phone", isGuest: true, isTakenFrom: true });
  const asked = {
    replace: (): void => undefined,
    whenNoneHeld: (then: () => void): void => {
      then();
    },
  };
  homeTold(asked, "Your place moved.", { moved: { credential: "moved-away", link: undefined } });
  mounted = await mount(withServices(<App />, services));
  const { container } = mounted;
  await settleUntil(() => container.textContent.includes("moved to the phone"));
  await settleUntil(() => currentNotice() === undefined);
  const takeBacks = [...document.querySelectorAll("button")].filter(
    (button) => button.textContent === "Take back",
  );
  expect(takeBacks).toHaveLength(1);
});

it("shows the seat as the server says the person's part moved to another device, and lets the app be once it lists it no more, with no reload", async () => {
  const listed = { sessionId: 3, memberId: 4, isHost: false, deviceName: "the Mac" };
  const services = servedBy(
    {
      ...shellAnswers,
      "GET /me/together": [
        [200, { sessions: [] }],
        [200, { sessions: [listed] }],
        [200, { sessions: [] }],
      ],
    },
    [],
    "token",
  );
  const sockets = liveAndSession();
  mounted = await mount(
    withServices(<App />, { ...services, openTogetherSocket: sockets.openSocket }),
  );
  const { container } = mounted;
  await sockets.live.accept();
  await settleUntil(() => isTheAppDrawn(container));
  await sockets.live.say({ type: "together" });
  await settleUntil(() => buttonWithText(container, "Move here") !== undefined);
  expect(isTheAppDrawn(container)).toBe(false);
  await sockets.live.say({ type: "together" });
  await settleUntil(() => isTheAppDrawn(container));
  expect(buttonWithText(container, "Move here")).toBeUndefined();
});

it("leaves a device receiving a cast as it is: a receiver of the guest's cast is no device of the session's", async () => {
  markReceiving(tabStorage(), 5);
  const services = servedBy({ ...shellAnswers, ...partOn("the Mac") }, [], "token");
  noteHostedElsewhere({ sessionId: 3, deviceName: "the Mac", isGuest: true });
  mounted = await mount(withServices(<App />, services));
  expect(buttonWithText(mounted.container, "Move here")).toBeUndefined();
});

it("leaves a host's other device as it is: a host uses any number of devices", async () => {
  const hosted = { sessionId: 3, memberId: 1, isHost: true, deviceName: "the Mac" };
  const services = servedBy(
    { ...shellAnswers, "GET /me/together": [200, { sessions: [hosted] }] },
    [],
    "token",
  );
  mounted = await mount(withServices(<App />, services));
  const { container } = mounted;
  await settleUntil(() => isTheAppDrawn(container));
  expect(buttonWithText(container, "Move here")).toBeUndefined();
});

it("asks a signed-in guest's other device opened by their link only the link's Move here, which takes the seat (D869)", async () => {
  const heard: Heard[] = [];
  const answers: Answers = {
    ...shellAnswers,
    ...partOn("the phone"),
    ...takenHere,
    "POST /together/join/check": [200, { isPlaceElsewhere: true }],
    "POST /together/join": [
      200,
      { sessionId: 3, memberId: 4, membershipCredential: "moved-by-link", locator: "here" },
    ],
  };
  const services = {
    ...servedBy(answers, heard, "token"),
    navigation: createNavigation(fakePlace("/t#789abcdefghjkmnpqrstvwxyz0123")),
  };
  // Known before the page draws, as from an earlier read: the seat is elsewhere from the start.
  noteHostedElsewhere({ sessionId: 3, deviceName: "the phone", isGuest: true, isTakenFrom: false });
  mounted = await mount(withServices(<App />, services));
  const { container } = mounted;
  await settleUntil(() => buttonWithText(container, "Move here") !== undefined);
  expect(buttonWithText(container, "Use it here")).toBeUndefined();
  await click(buttonWithText(container, "Move here"));
  const joins = heard.filter((each) => each.methodAndPath === "POST /together/join");
  expect(joins.map((each) => each.body)).toEqual([
    expect.objectContaining({ secret: "789abcdefghjkmnpqrstvwxyz0123", shouldMoveHere: true }),
  ]);
  await settleUntil(() => buttonWithText(container, "Move here") === undefined);
  expect(buttonWithText(container, "Use it here")).toBeUndefined();
  expect(heard.map((each) => each.methodAndPath)).not.toContain("POST /together/3/part-here");
  expect(window.localStorage.getItem("orpheum.together.viewer")).toContain("moved-by-link");
});

it("sends a guest's device offering Move here home once the session ends, so the film it was on plays by itself no more (D878)", async () => {
  const heard: Heard[] = [];
  const listed = { sessionId: 3, memberId: 4, isHost: false, deviceName: "the Mac" };
  const place = fakePlace("/play/5");
  const services = {
    ...servedBy(
      {
        ...shellAnswers,
        "GET /me/together": [
          [200, { sessions: [listed] }],
          [200, { sessions: [] }],
        ],
      },
      heard,
      "token",
    ),
    navigation: createNavigation(place),
  };
  const sockets = liveAndSession();
  noteHostedElsewhere({ sessionId: 3, deviceName: "the Mac", isGuest: true });
  mounted = await mount(
    withServices(<App />, { ...services, openTogetherSocket: sockets.openSocket }),
  );
  const { container } = mounted;
  await sockets.live.accept();
  await settleUntil(() => buttonWithText(container, "Move here") !== undefined);
  const askedBeforeTheEnd = heard.length;
  await sockets.live.say({ type: "together" });
  await settleUntil(() => isTheAppDrawn(container));
  expect(place.location.pathname).toBe("/");
  expect(heard.slice(askedBeforeTheEnd).map((each) => each.methodAndPath)).not.toContainEqual(
    expect.stringMatching(/\/5\b/u),
  );
});
