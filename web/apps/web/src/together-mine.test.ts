// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
  failOnUnexpectedRequests,
  type Heard,
  refusal,
  servedBy,
  unreachable,
} from "./test-dom.tsx";
import {
  haveBackMySessions,
  moveGuestPartHere,
  moveHostingHere,
  noteGuestPlaceTakenFrom,
} from "./together-mine.ts";
import { browserStorage } from "./browser-storage.ts";
import { noteHostedElsewhere, readHostedElsewhere } from "./session-store.ts";
import { forgetEveryAnswer } from "./use-resource.ts";

beforeEach(() => {
  window.sessionStorage.clear();
  window.localStorage.clear();
  noteHostedElsewhere(undefined);
  forgetEveryAnswer(); // each test's server answers its own GET /me/together
});

// GET /me/together was asked twice as the page opened (D891 §3).
describe("the person's sessions, read a moment ago", () => {
  it("are had back with nothing asked again, and asked anew where the server said they changed", async () => {
    const heard: Heard[] = [];
    const { api } = servedBy({ "GET /me/together": [200, { sessions: [] }] }, heard, "token");
    const asks = (): number =>
      heard.filter((each) => each.methodAndPath === "GET /me/together").length;
    await haveBackMySessions(api);
    await haveBackMySessions(api);
    expect(asks()).toBe(1);
    await haveBackMySessions(api, true);
    expect(asks()).toBe(2);
  });
});

// This file never mounts, so it owns the check unmount() would otherwise do for it (finding 2,
// test-architecture-2026-10-26.md; test-dom.tsx's servedBy doc).
afterEach(failOnUnexpectedRequests);

describe("having back the sessions a signed-in person is in (D267 §2)", () => {
  it("keeps the one they joined in the browser, and none for the one they host on another device, noted as on there, by its name (D442 §1)", async () => {
    const { api } = servedBy(
      {
        "GET /me/together": [
          200,
          {
            sessions: [
              { sessionId: 3, memberId: 1, isHost: true, deviceName: "the Mac" },
              {
                sessionId: 7,
                memberId: 9,
                isHost: false,
                membershipCredential: "joined",
                locator: "joined-locator",
              },
            ],
          },
        ],
      },
      [],
      "token",
    );
    await haveBackMySessions(api);
    expect(window.sessionStorage.getItem("orpheum.together.host")).toBeNull();
    expect(readHostedElsewhere()).toEqual({ sessionId: 3, deviceName: "the Mac" });
    expect(window.localStorage.getItem("orpheum.together.viewer")).toContain("joined");
    expect(window.localStorage.getItem("orpheum.together.viewer")).toContain("joined-locator");
  });

  it("has back a session the person hosts on another device as a guest's neither, though another device of theirs joined it as a guest (the owner's Chrome, 2026-10-29; D442 §1)", async () => {
    const { api } = servedBy(
      {
        "GET /me/together": [
          200,
          {
            sessions: [
              { sessionId: 45, memberId: 46, isHost: true },
              { sessionId: 45, memberId: 50, isHost: false, membershipCredential: "the-phone's" },
            ],
          },
        ],
      },
      [],
      "token",
    );
    await haveBackMySessions(api);
    expect(window.sessionStorage.getItem("orpheum.together.host")).toBeNull();
    expect(window.localStorage.getItem("orpheum.together.viewer")).toBeNull();
    expect(readHostedElsewhere()).toEqual({ sessionId: 45, deviceName: undefined });
  });

  it("keeps hosting on the device that started the session, its page reloaded, noting it hosted nowhere else (D442 §1)", async () => {
    const kept = JSON.stringify({ sessionId: 3, credential: "this-device" });
    window.sessionStorage.setItem("orpheum.together.host", kept);
    const { api } = servedBy(
      {
        "GET /me/together": [
          200,
          { sessions: [{ sessionId: 3, memberId: 1, isHost: true, deviceName: "this one" }] },
        ],
      },
      [],
      "token",
    );
    await haveBackMySessions(api);
    expect(window.sessionStorage.getItem("orpheum.together.host")).toBe(kept);
    expect(readHostedElsewhere()).toBeUndefined();
  });

  it("notes a session the person joined signed in, their part on another device, as a guest's elsewhere, by its name, and keeps no membership for it (D555)", async () => {
    const { api } = servedBy(
      {
        "GET /me/together": [
          200,
          { sessions: [{ sessionId: 7, memberId: 9, isHost: false, deviceName: "the Mac" }] },
        ],
      },
      [],
      "token",
    );
    await haveBackMySessions(api);
    expect(window.localStorage.getItem("orpheum.together.viewer")).toBeNull();
    expect(readHostedElsewhere()).toEqual({ sessionId: 7, deviceName: "the Mac", isGuest: true });
  });

  it("notes a joined session as elsewhere on none of the person's devices that keeps it, its page reloaded (D555)", async () => {
    const kept = JSON.stringify({ sessionId: 7, credential: "this-device" });
    window.localStorage.setItem("orpheum.together.viewer", kept);
    const { api } = servedBy(
      {
        "GET /me/together": [
          200,
          { sessions: [{ sessionId: 7, memberId: 9, isHost: false, deviceName: "this one" }] },
        ],
      },
      [],
      "token",
    );
    await haveBackMySessions(api);
    expect(window.localStorage.getItem("orpheum.together.viewer")).toBe(kept);
    expect(readHostedElsewhere()).toBeUndefined();
  });

  it("takes a guest's part on another device here, this browser keeping it from then on (D555)", async () => {
    noteHostedElsewhere({ sessionId: 7, deviceName: "the Mac", isGuest: true });
    const { api } = servedBy(
      {
        "POST /together/7/part-here": [
          200,
          { sessionId: 7, memberId: 9, membershipCredential: "moved-here", locator: "here" },
        ],
      },
      [],
      "token",
    );
    expect(await moveGuestPartHere(api, { sessionId: 7, move: "moveHere" }, "key")).toBe(true);
    expect(window.localStorage.getItem("orpheum.together.viewer")).toContain("moved-here");
    expect(readHostedElsewhere()).toBeUndefined();
  });

  it("moves the session hosted on another device here, this tab its host from then on (D442 §2)", async () => {
    noteHostedElsewhere({ sessionId: 3, deviceName: "the Mac" });
    const { api } = servedBy(
      { "POST /together/3/host-here": [200, { sessionId: 3, membershipCredential: "moved-here" }] },
      [],
      "token",
    );
    await moveHostingHere(api, { sessionId: 3, move: "moveHere" }, "key");
    expect(window.sessionStorage.getItem("orpheum.together.host")).toContain("moved-here");
    expect(readHostedElsewhere()).toBeUndefined();
  });

  it("moves a guest's place back here by the credential it was held by here, keeping the locator held with it where the server names none (D871 §2)", async () => {
    window.localStorage.setItem(
      "orpheum.together.viewer",
      JSON.stringify({ sessionId: 7, credential: "was-here", locator: "held-locator" }),
    );
    noteGuestPlaceTakenFrom(browserStorage());
    window.localStorage.removeItem("orpheum.together.viewer");
    const heard: Heard[] = [];
    const { api } = servedBy(
      {
        "POST /together/7/part-here": [
          200,
          { sessionId: 7, memberId: 9, membershipCredential: "was-here", locator: "" },
        ],
      },
      heard,
      "token",
    );
    expect(await moveGuestPartHere(api, { sessionId: 7, move: "moveHere" }, "key")).toBe(true);
    expect(heard.find((each) => each.methodAndPath === "POST /together/7/part-here")?.body).toEqual(
      { heldCredential: "was-here", move: "moveHere" },
    );
    expect(window.localStorage.getItem("orpheum.together.viewer")).toContain("held-locator");
    expect(window.localStorage.getItem("orpheum.together.heldHere")).toBeNull();
  });

  it("moves a hosted session back here by the credential this device hosted it by, and sends none for a session it never held (D871 §2)", async () => {
    window.localStorage.setItem(
      "orpheum.together.heldHere",
      JSON.stringify({ sessionId: 3, credential: "hosted-here" }),
    );
    const heard: Heard[] = [];
    const { api } = servedBy(
      {
        "POST /together/3/host-here": [200, { sessionId: 3, membershipCredential: "hosted-here" }],
        "POST /together/4/host-here": [200, { sessionId: 4, membershipCredential: "made" }],
      },
      heard,
      "token",
    );
    await moveHostingHere(api, { sessionId: 4, move: "moveHere" }, "key");
    await moveHostingHere(api, { sessionId: 3, move: "moveHere" }, "key");
    expect(heard.map((each) => each.body)).toEqual([
      { move: "moveHere" },
      { heldCredential: "hosted-here", move: "moveHere" },
    ]);
  });

  it("forgets a session hosted on another device that the server no longer has, as it is moved here, so a new one may start", async () => {
    noteHostedElsewhere({ sessionId: 3, deviceName: "the Mac" });
    const { api } = servedBy(
      { "POST /together/3/host-here": refusal(404, "notFound") },
      [],
      "token",
    );
    await moveHostingHere(api, { sessionId: 3, move: "moveHere" }, "key");
    expect(window.sessionStorage.getItem("orpheum.together.host")).toBeNull();
    expect(readHostedElsewhere()).toBeUndefined();
  });

  it("forgets a session this tab hosts that the server no longer has, so its sign goes (the owner, 2026-10-11)", async () => {
    window.sessionStorage.setItem(
      "orpheum.together.host",
      JSON.stringify({ sessionId: 3, credential: "before-the-restart" }),
    );
    const viewing = JSON.stringify({ sessionId: 7, credential: "a-guest" });
    window.localStorage.setItem("orpheum.together.viewer", viewing);
    const { api } = servedBy({ "GET /me/together": [200, { sessions: [] }] }, [], "token");
    await haveBackMySessions(api);
    expect(window.sessionStorage.getItem("orpheum.together.host")).toBeNull();
    // A guest's membership is its page's to end: it hears the session is gone itself.
    expect(window.localStorage.getItem("orpheum.together.viewer")).toBe(viewing);
  });

  it("keeps a hosted session when the server cannot be asked", async () => {
    const kept = JSON.stringify({ sessionId: 3, credential: "this-device" });
    window.sessionStorage.setItem("orpheum.together.host", kept);
    const { api } = servedBy({ "GET /me/together": unreachable }, [], "token");
    await haveBackMySessions(api).catch(() => undefined);
    expect(window.sessionStorage.getItem("orpheum.together.host")).toBe(kept);
  });

  it("keeps a session started while the server answered", async () => {
    const { api } = servedBy({ "GET /me/together": [200, { sessions: [] }] }, [], "token");
    const asking = haveBackMySessions(api);
    const started = JSON.stringify({ sessionId: 4, credential: "just-started" });
    window.sessionStorage.setItem("orpheum.together.host", started);
    await asking;
    expect(window.sessionStorage.getItem("orpheum.together.host")).toBe(started);
  });
});

// D867 §13, the owner: "Always offer take back."
describe("Take back, for a signed-in guest whose place moved away from this device", () => {
  /** A signed-in guest's place in session 7, joined here by its link, then moved away. */
  function takenFrom(): void {
    window.localStorage.setItem(
      "orpheum.together.viewer",
      JSON.stringify({ sessionId: 7, credential: "was-here", link: "the-link" }),
    );
    noteGuestPlaceTakenFrom(browserStorage());
    window.localStorage.removeItem("orpheum.together.viewer");
  }

  it("notes the place as taken from here, without the link it was joined by: the seat is taken back by Take back, not by its link (D867 §14, D871 §10)", () => {
    takenFrom();
    expect(readHostedElsewhere()).toEqual({
      sessionId: 7,
      deviceName: undefined,
      isGuest: true,
      isTakenFrom: true,
    });
  });

  it("drops it once the person's sessions lack it, the place gone (D867 §14)", async () => {
    takenFrom();
    const { api } = servedBy({ "GET /me/together": [200, { sessions: [] }] }, [], "token");
    await haveBackMySessions(api);
    expect(readHostedElsewhere()).toBeUndefined();
  });

  it("keeps it taken from here as the person's sessions name it on their other device", async () => {
    takenFrom();
    const { api } = servedBy(
      {
        "GET /me/together": [
          200,
          { sessions: [{ sessionId: 7, memberId: 9, isHost: false, deviceName: "the phone" }] },
        ],
      },
      [],
      "token",
    );
    await haveBackMySessions(api);
    expect(readHostedElsewhere()).toMatchObject({
      sessionId: 7,
      deviceName: "the phone",
      isGuest: true,
      isTakenFrom: true,
    });
  });

  it("keeps a host's session taken from here taken as it is had back, and drops it once it is gone", async () => {
    noteHostedElsewhere({ sessionId: 3, deviceName: "the phone", isTakenFrom: true });
    const { api } = servedBy(
      {
        "GET /me/together": [
          [
            200,
            { sessions: [{ sessionId: 3, memberId: 1, isHost: true, deviceName: "the phone" }] },
          ],
          [200, { sessions: [] }],
        ],
      },
      [],
      "token",
    );
    await haveBackMySessions(api);
    expect(readHostedElsewhere()).toMatchObject({ sessionId: 3, isTakenFrom: true });
    await haveBackMySessions(api, true); // the server said the sessions changed: read anew
    expect(readHostedElsewhere()).toBeUndefined();
  });
});
