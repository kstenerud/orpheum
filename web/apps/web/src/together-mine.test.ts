// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
  failOnUnexpectedRequests,
  refusal,
  servedBy,
  unreachable,
  type Heard,
} from "./test-dom.tsx";
import {
  haveBackMySessions,
  moveGuestPartHere,
  moveHostingHere,
  movePlaceBackByLink,
  noteGuestPlaceTakenFrom,
} from "./together-mine.ts";
import { noteHostedElsewhere, readHostedElsewhere } from "./session-store.ts";

beforeEach(() => {
  window.sessionStorage.clear();
  window.localStorage.clear();
  noteHostedElsewhere(undefined);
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
    expect(await moveGuestPartHere(api, 7, "key")).toBe(true);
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
    await moveHostingHere(api, 3, "key");
    expect(window.sessionStorage.getItem("orpheum.together.host")).toContain("moved-here");
    expect(readHostedElsewhere()).toBeUndefined();
  });

  it("forgets a session hosted on another device that the server no longer has, as it is moved here, so a new one may start", async () => {
    noteHostedElsewhere({ sessionId: 3, deviceName: "the Mac" });
    const { api } = servedBy(
      { "POST /together/3/host-here": refusal(404, "notFound") },
      [],
      "token",
    );
    await moveHostingHere(api, 3, "key");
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
    noteGuestPlaceTakenFrom();
    window.localStorage.removeItem("orpheum.together.viewer");
  }

  it("notes the place as taken from here, with the link it was joined by", () => {
    takenFrom();
    expect(readHostedElsewhere()).toEqual({
      sessionId: 7,
      deviceName: undefined,
      isGuest: true,
      isTakenFrom: true,
      link: "the-link",
    });
  });

  it("keeps it noted though the person's sessions lack it, the place another account's by its link", async () => {
    takenFrom();
    const { api } = servedBy({ "GET /me/together": [200, { sessions: [] }] }, [], "token");
    await haveBackMySessions(api);
    expect(readHostedElsewhere()).toMatchObject({
      sessionId: 7,
      isTakenFrom: true,
      link: "the-link",
    });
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
    await haveBackMySessions(api);
    expect(readHostedElsewhere()).toBeUndefined();
  });

  it("moves the place back here by its link, asking nothing more, this browser keeping it", async () => {
    takenFrom();
    const heard: Heard[] = [];
    const { api } = servedBy(
      {
        "POST /together/join": [
          200,
          { sessionId: 7, memberId: 9, membershipCredential: "taken-back", locator: "here" },
        ],
      },
      heard,
      "token",
    );
    expect(await movePlaceBackByLink(api, "the-link", "key")).toBe(true);
    expect(heard.at(-1)).toEqual({
      methodAndPath: "POST /together/join",
      body: { secret: "the-link", shouldMoveHere: true },
    });
    expect(JSON.parse(window.localStorage.getItem("orpheum.together.viewer") ?? "{}")).toEqual({
      sessionId: 7,
      credential: "taken-back",
      locator: "here",
      link: "the-link",
    });
    expect(readHostedElsewhere()).toBeUndefined();
  });
});
