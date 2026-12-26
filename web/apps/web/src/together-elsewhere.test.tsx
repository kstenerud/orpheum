// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

/**
 * A session the person is in on another of their devices, in the session sheet's Watching with
 * (together-watching-with.tsx, D752 §4): where it is, and Host from here or Move it here, following
 * what the server says of the person's part with no reload.
 */

import "./i18n.ts";
import type { JSX } from "react";
import { afterEach, expect, it } from "vitest";

import { LiveProvider } from "./live.tsx";
import { resumes } from "./router.ts";
import { noteHostedElsewhere } from "./session-store.ts";
import { SessionSheet } from "./session-sheet.tsx";
import {
  buttonWithText,
  click,
  mount,
  servedBy,
  settleUntil,
  type Heard,
  type Mounted,
} from "./test-dom.tsx";
import { withServices } from "./test-services.tsx";
import { liveAndSession, theSheetsDevices } from "./test-together.ts";

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
  window.sessionStorage.clear();
  window.localStorage.clear();
  noteHostedElsewhere(undefined);
});

/** The session this tab hosts, as the server tells it. */
const hostedSession = {
  sessionId: 3,
  links: [],
  members: [{ id: 1, name: "Karl", isHost: true, devices: [] }],
};

/** The sheet open at Watching with, over the Play page of film 9. */
function TheSheet(): JSX.Element {
  return <SessionSheet section="watchingWith" onClose={() => undefined} />;
}

/** Watching with's section of the sheet open. */
function watchingWith(): HTMLElement {
  const section = document.querySelectorAll<HTMLElement>("dialog[open] .session-sheet__section")[1];
  if (section === undefined) {
    throw new Error("no Watching with in the sheet");
  }
  return section;
}

it("says the session the person hosts is on another device, by its name, and hosts it from here, this tab its host then (D442 §2, D740 §4)", async () => {
  const heard: Heard[] = [];
  const services = servedBy(
    {
      ...theSheetsDevices,
      "POST /together/3/host-here": [200, { sessionId: 3, membershipCredential: "moved-here" }],
      "GET /together/3": [200, hostedSession],
    },
    heard,
    "token",
  );
  services.navigation.go({ screen: "play", fileId: 9, start: resumes });
  noteHostedElsewhere({ sessionId: 3, deviceName: "the Mac" });
  mounted = await mount(withServices(<TheSheet />, services));
  await settleUntil(() => buttonWithText(watchingWith(), "Host from here") !== undefined);
  expect(watchingWith().textContent).toContain("Now hosting on the Mac.");
  // Starting another would end the one on the Mac (D372 §8): it is not offered.
  expect(buttonWithText(watchingWith(), "Invite someone")).toBeUndefined();
  await click(buttonWithText(watchingWith(), "Host from here"));
  expect(heard.map((each) => each.methodAndPath)).toContain("POST /together/3/host-here");
  await settleUntil(() => buttonWithText(watchingWith(), "End session for everyone") !== undefined);
  expect(window.sessionStorage.getItem("orpheum.together.host")).toContain("moved-here");
  expect(buttonWithText(watchingWith(), "Host from here")).toBeUndefined();
});

it("says the part the person has as a guest is on another device, by its name, in a guest's words, and takes it here (D555)", async () => {
  const heard: Heard[] = [];
  const services = servedBy(
    {
      ...theSheetsDevices,
      "POST /together/3/part-here": [
        200,
        { sessionId: 3, memberId: 4, membershipCredential: "moved-here", locator: "here" },
      ],
    },
    heard,
    "token",
  );
  services.navigation.go({ screen: "play", fileId: 9, start: resumes });
  noteHostedElsewhere({ sessionId: 3, deviceName: "the Mac", isGuest: true });
  mounted = await mount(withServices(<TheSheet />, services));
  await settleUntil(() => buttonWithText(watchingWith(), "Move it here") !== undefined);
  expect(watchingWith().textContent).toContain("You're watching together on the Mac.");
  expect(buttonWithText(watchingWith(), "Invite someone")).toBeUndefined();
  await click(buttonWithText(watchingWith(), "Move it here"));
  expect(heard.map((each) => each.methodAndPath)).toContain("POST /together/3/part-here");
  expect(heard.map((each) => each.methodAndPath)).not.toContain("POST /together/3/host-here");
  await settleUntil(() => buttonWithText(watchingWith(), "Move it here") === undefined);
  expect(window.localStorage.getItem("orpheum.together.viewer")).toContain("moved-here");
});

it("offers to move here the part the person took on another device while the sheet stayed open, as the server says it changed, with no reload", async () => {
  const services = servedBy(
    {
      ...theSheetsDevices,
      "GET /me/together": [
        200,
        { sessions: [{ sessionId: 3, memberId: 4, isHost: false, deviceName: "the Mac" }] },
      ],
    },
    [],
    "token",
  );
  services.navigation.go({ screen: "play", fileId: 9, start: resumes });
  const sockets = liveAndSession();
  mounted = await mount(
    withServices(
      <LiveProvider>
        <TheSheet />
      </LiveProvider>,
      { ...services, openTogetherSocket: sockets.openSocket },
    ),
  );
  await sockets.live.accept();
  await settleUntil(() => buttonWithText(watchingWith(), "Invite someone") !== undefined);
  expect(buttonWithText(watchingWith(), "Move it here")).toBeUndefined();
  await sockets.live.say({ type: "together" });
  await settleUntil(() => buttonWithText(watchingWith(), "Move it here") !== undefined);
  expect(watchingWith().textContent).toContain("You're watching together on the Mac.");
  expect(buttonWithText(watchingWith(), "Invite someone")).toBeUndefined();
});

it("stops offering to move a session here once the server says the person's part changed and lists it no more, its session ended, with no reload", async () => {
  const services = servedBy(
    { ...theSheetsDevices, "GET /me/together": [200, { sessions: [] }] },
    [],
    "token",
  );
  services.navigation.go({ screen: "play", fileId: 9, start: resumes });
  noteHostedElsewhere({ sessionId: 3, deviceName: "the Mac", isGuest: true });
  const sockets = liveAndSession();
  mounted = await mount(
    withServices(
      <LiveProvider>
        <TheSheet />
      </LiveProvider>,
      { ...services, openTogetherSocket: sockets.openSocket },
    ),
  );
  await sockets.live.accept();
  await settleUntil(() => buttonWithText(watchingWith(), "Move it here") !== undefined);
  await sockets.live.say({ type: "together" });
  await settleUntil(() => buttonWithText(watchingWith(), "Move it here") === undefined);
  expect(buttonWithText(watchingWith(), "Invite someone")).toBeDefined();
});

it("asks first where Host from here ends casts, naming each, and hosts it here once confirmed (D867 §7)", async () => {
  const heard: Heard[] = [];
  const services = servedBy(
    {
      ...theSheetsDevices,
      "POST /together/3/host-here": [200, { sessionId: 3, membershipCredential: "moved-here" }],
      "GET /together/3": [200, hostedSession],
    },
    heard,
    "token",
  );
  services.navigation.go({ screen: "play", fileId: 9, start: resumes });
  noteHostedElsewhere({ sessionId: 3, deviceName: "the Mac", castsEnding: ["the guest's TV"] });
  mounted = await mount(withServices(<TheSheet />, services));
  await settleUntil(() => buttonWithText(watchingWith(), "Host from here") !== undefined);
  await click(buttonWithText(watchingWith(), "Host from here"));
  expect(heard.map((each) => each.methodAndPath)).not.toContain("POST /together/3/host-here");
  const asked = document.body.textContent;
  expect(asked).toContain("Casting to the guest's TV ends.");
  expect(asked).toContain("An AirPlay cast from that device ends.");
  // the innermost open dialog saying the question, which the sheet's own holds
  const question = [...document.querySelectorAll<HTMLElement>("dialog[open]")].findLast((each) =>
    each.textContent.includes("Host from here?"),
  );
  await click(question === undefined ? undefined : buttonWithText(question, "Host from here"));
  await settleUntil(() =>
    heard.some((each) => each.methodAndPath === "POST /together/3/host-here"),
  );
  expect(heard.map((each) => each.methodAndPath)).toContain("POST /together/3/host-here");
});

it("offers Take back on the device the session moved away from, which asks nothing (D867 §13)", async () => {
  const heard: Heard[] = [];
  const services = servedBy(
    {
      ...theSheetsDevices,
      "POST /together/3/host-here": [200, { sessionId: 3, membershipCredential: "moved-here" }],
      "GET /together/3": [200, hostedSession],
    },
    heard,
    "token",
  );
  services.navigation.go({ screen: "play", fileId: 9, start: resumes });
  noteHostedElsewhere({
    sessionId: 3,
    deviceName: "the Mac",
    castsEnding: ["the guest's TV"],
    isTakenFrom: true,
  });
  mounted = await mount(withServices(<TheSheet />, services));
  await settleUntil(() => buttonWithText(watchingWith(), "Take back") !== undefined);
  expect(watchingWith().textContent).toContain("Now hosting on the Mac.");
  expect(buttonWithText(watchingWith(), "Host from here")).toBeUndefined();
  await click(buttonWithText(watchingWith(), "Take back"));
  expect(heard.map((each) => each.methodAndPath)).toContain("POST /together/3/host-here");
});
