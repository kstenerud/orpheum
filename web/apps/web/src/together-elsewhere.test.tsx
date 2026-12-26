// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

/**
 * A session the person is in on another of their devices, in the session sheet's Watching with
 * (together-watching-with.tsx, D752 §4): on the host's other device, nothing until a Watch Together
 * press asks Host from here (D867 §14); Take back where it moved away; a signed-in guest's part
 * elsewhere is the seat's screen's (together-seat.test.tsx).
 */

import "./i18n.ts";
import type { JSX } from "react";
import { afterEach, expect, it } from "vitest";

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
import { theSheetsDevices } from "./test-together.ts";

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

/** The innermost open dialog whose words hold words: a question over the sheet's own. */
function dialogSaying(words: string): HTMLElement | undefined {
  return [...document.querySelectorAll<HTMLElement>("dialog[open]")].findLast((each) =>
    each.textContent.includes(words),
  );
}

it("looks on the host's other device as with no session, and says where it is only at Invite someone, which asks Host from here (D867 §14)", async () => {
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
  await settleUntil(() => buttonWithText(watchingWith(), "Invite someone") !== undefined);
  expect(watchingWith().textContent).not.toContain("the Mac");
  expect(buttonWithText(watchingWith(), "Host from here")).toBeUndefined();
  await click(buttonWithText(watchingWith(), "Invite someone"));
  const question = dialogSaying("You have a session on the Mac.");
  expect(question?.textContent).toContain("Host from here moves it to this device.");
  expect(question?.textContent).toContain("If it casts by AirPlay there, that cast ends.");
  await click(question === undefined ? undefined : buttonWithText(question, "Host from here"));
  await settleUntil(() => buttonWithText(watchingWith(), "End session for everyone") !== undefined);
  expect(heard.map((each) => each.methodAndPath)).toContain("POST /together/3/host-here");
  expect(window.sessionStorage.getItem("orpheum.together.host")).toContain("moved-here");
});

it("does nothing when the host declines Host from here, and asks again at the next press (D867 §14)", async () => {
  const heard: Heard[] = [];
  const services = servedBy({ ...theSheetsDevices }, heard, "token");
  services.navigation.go({ screen: "play", fileId: 9, start: resumes });
  noteHostedElsewhere({ sessionId: 3, deviceName: "the Mac" });
  mounted = await mount(withServices(<TheSheet />, services));
  await settleUntil(() => buttonWithText(watchingWith(), "Invite someone") !== undefined);
  const asked = heard.length;
  await click(buttonWithText(watchingWith(), "Invite someone"));
  const question = dialogSaying("You have a session on the Mac.");
  await click(question === undefined ? undefined : buttonWithText(question, "Not now"));
  expect(dialogSaying("You have a session on the Mac.")).toBeUndefined();
  // Nothing sent, no invite opened, no session started: as it was.
  expect(heard.slice(asked).map((each) => each.methodAndPath)).toEqual([]);
  expect(document.body.textContent).not.toContain("Who is it for?");
  expect(window.sessionStorage.getItem("orpheum.together.host")).toBeNull();
  await click(buttonWithText(watchingWith(), "Invite someone"));
  expect(dialogSaying("You have a session on the Mac.")).toBeDefined();
});

it("asks with no device named where the other device's name is not known (D867 §14)", async () => {
  const services = servedBy({ ...theSheetsDevices }, [], "token");
  services.navigation.go({ screen: "play", fileId: 9, start: resumes });
  noteHostedElsewhere({ sessionId: 3, deviceName: undefined });
  mounted = await mount(withServices(<TheSheet />, services));
  await settleUntil(() => buttonWithText(watchingWith(), "Invite someone") !== undefined);
  await click(buttonWithText(watchingWith(), "Invite someone"));
  expect(dialogSaying("You have a session on another of your devices.")).toBeDefined();
});

it("offers a signed-in guest's part on another device nowhere in the sheet: the seat's screen offers it (D867 §14)", async () => {
  const services = servedBy({ ...theSheetsDevices }, [], "token");
  services.navigation.go({ screen: "play", fileId: 9, start: resumes });
  noteHostedElsewhere({ sessionId: 3, deviceName: "the Mac", isGuest: true });
  mounted = await mount(withServices(<TheSheet />, services));
  await settleUntil(() => buttonWithText(watchingWith(), "Invite someone") !== undefined);
  expect(watchingWith().textContent).not.toContain("the Mac");
  expect(buttonWithText(watchingWith(), "Host from here")).toBeUndefined();
});

it("names in Host from here's question the one cast the move ends, and AirPlay not beside it (D867 §14)", async () => {
  const services = servedBy({ ...theSheetsDevices }, [], "token");
  services.navigation.go({ screen: "play", fileId: 9, start: resumes });
  noteHostedElsewhere({ sessionId: 3, deviceName: "the Mac", castsEnding: ["the guest's TV"] });
  mounted = await mount(withServices(<TheSheet />, services));
  await settleUntil(() => buttonWithText(watchingWith(), "Invite someone") !== undefined);
  await click(buttonWithText(watchingWith(), "Invite someone"));
  const question = dialogSaying("You have a session on the Mac.");
  expect([...(question?.querySelectorAll("li") ?? [])].map((each) => each.textContent)).toEqual([
    "Casting to the guest's TV ends.",
  ]);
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
