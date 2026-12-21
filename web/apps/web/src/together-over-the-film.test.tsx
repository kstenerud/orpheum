// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";
import type { TogetherSnapshot } from "@orpheum/sdk/together-connection-snapshot";
import { act, useState, type JSX } from "react";
import { afterEach, expect, it } from "vitest";

import { resumes } from "./router.ts";
import type { Services } from "./services.ts";
import {
  buttonNamed,
  buttonWithText,
  click,
  enter,
  mount,
  servedBy,
  settleUntil,
  submit,
  type Heard,
  type Mounted,
  pressToStartTheCast,
} from "./test-dom.tsx";
import { tabStorage } from "./browser-storage.ts";
import { LiveProvider } from "./live.tsx";
import { withServices } from "./test-services.tsx";
import { liveAndSession } from "./test-together.ts";
import { CanStartTogetherContext } from "./together-can-start.ts";
import { useMembership } from "./together-membership.ts";
import { feedSession, noteHostedElsewhere } from "./session-store.ts";
import { TogetherButton, TogetherPanel } from "./together-over-the-film.tsx";

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
  window.sessionStorage.clear();
  window.localStorage.clear();
  noteHostedElsewhere(undefined);
});

const signLabel = "Watch Together is on: its controls";

/** The session this tab hosts, as the server tells it. */
const hostedSession = {
  sessionId: 3,
  links: [],
  members: [{ id: 1, name: "Karl", isHost: true, devices: [] }],
};

/** This tab hosting session 3, its details and its end served (heard into heard). */
function hosting(heard: Heard[] = []): Services {
  window.sessionStorage.setItem(
    "orpheum.together.host",
    JSON.stringify({ sessionId: 3, credential: "host-credential" }),
  );
  const services = servedBy(
    { "GET /together/3": [200, hostedSession], "DELETE /together/3": [204, undefined] },
    heard,
    "token",
  );
  services.navigation.go({ screen: "play", fileId: 9, start: resumes });
  return services;
}

/** This browser a guest in session 8, by its membership. */
function guesting(): Services {
  window.localStorage.setItem(
    "orpheum.together.viewer",
    JSON.stringify({ sessionId: 8, credential: "guest-credential" }),
  );
  return servedBy({}, [], "token");
}

/**
 * A panel holding state of its own, as the voice controls do: a count its button raises; and a way
 * to leave, which takes the panel off its page, as a guest's Leave does.
 */
function Counting(props: { readonly onLeave: () => void }): JSX.Element {
  const [count, setCount] = useState(0);
  return (
    <>
      <button
        type="button"
        className="counting"
        onClick={() => {
          setCount(count + 1);
        }}
      >
        {`Count ${String(count)}`}
      </button>
      <button type="button" onClick={props.onLeave}>
        Leave
      </button>
    </>
  );
}

function Player(props: {
  readonly hasPanel: boolean;
  readonly onOpenChange: (isOpen: boolean) => void;
}): JSX.Element {
  const [hasPanel, setHasPanel] = useState(props.hasPanel);
  return (
    <>
      <div className="page">
        {hasPanel ? (
          <TogetherPanel>
            <Counting
              onLeave={() => {
                setHasPanel(false);
              }}
            />
          </TogetherPanel>
        ) : null}
      </div>
      <div className="player-overlay">
        <TogetherButton isOverVideo onOpenChange={props.onOpenChange} />
      </div>
    </>
  );
}

function sign(): HTMLButtonElement | null {
  return document.querySelector<HTMLButtonElement>(
    `.player-overlay :is(button, [role=button])[aria-label="${signLabel}"]`,
  );
}

/** Presses the sign over the film and waits for the dialog it opens there. */
async function openOverTheFilm(): Promise<HTMLDialogElement> {
  await act(async () => {
    sign()?.click();
    await Promise.resolve();
  });
  await settleUntil(
    () => document.querySelector(".player-overlay dialog[open] .counting") !== null,
  );
  const dialog = document.querySelector<HTMLDialogElement>(".player-overlay dialog[open]");
  if (dialog === null) {
    throw new Error("no dialog over the film");
  }
  return dialog;
}

it("shows Watch Together's sign over the film only while a session's panel is drawn, blue", async () => {
  mounted = await mount(withServices(<Player hasPanel={false} onOpenChange={() => undefined} />));
  expect(sign()).toBeNull();
  mounted.unmount();
  mounted = await mount(withServices(<Player hasPanel onOpenChange={() => undefined} />));
  await settleUntil(() => sign() !== null);
  expect(sign()?.classList.contains("icon-button--over-video")).toBe(true);
  expect(sign()?.classList.contains("icon-button--running")).toBe(true);
});

// D740's two groups (board 22): 👥 over the film carries how many are in the session.
it("counts the session's people on Watch Together's sign over the film", async () => {
  const snapshot = {
    status: "connected",
    memberId: 1,
    isHost: true,
    roster: [
      { id: 1, name: "Ann", joinOrder: 0, isHost: true, devices: [] },
      { id: 2, name: "Dan", joinOrder: 1, isHost: false, devices: [] },
      { id: 3, name: "Kim", joinOrder: 2, isHost: false, devices: [] },
    ],
  } as unknown as TogetherSnapshot;
  mounted = await mount(
    withServices(<Player hasPanel onOpenChange={() => undefined} />, hosting()),
  );
  await settleUntil(() => sign() !== null);
  // Fed after the mount, which forgets the store's sessions as a page loaded anew.
  const detach = feedSession("host-credential", {
    subscribe: () => () => undefined,
    snapshot: () => snapshot,
  });
  try {
    await settleUntil(() => document.querySelector(".together-button__count") !== null);
    expect(document.querySelector(".together-button__count")?.textContent).toBe("3");
  } finally {
    detach();
  }
});

it("moves the session's panel, its state kept, into the dialog the sign opens over the film, and back to its page as it closes", async () => {
  const opens: boolean[] = [];
  mounted = await mount(
    withServices(<Player hasPanel onOpenChange={(isOpen) => opens.push(isOpen)} />, hosting()),
  );
  await settleUntil(() => sign() !== null);
  const counting = document.querySelector<HTMLButtonElement>(".page .counting");
  if (counting === null) {
    throw new Error("the panel is not drawn on its page");
  }
  await click(counting);
  const dialog = await openOverTheFilm();
  const moved = dialog.querySelector(".counting");
  // The same element, never drawn again: what it held goes on.
  expect(moved).toBe(counting);
  expect(moved?.textContent).toBe("Count 1");
  expect(document.querySelector(".page .counting")).toBeNull();
  expect(opens).toEqual([true]);
  await act(async () => {
    buttonNamed(dialog, "Done")?.click();
    await Promise.resolve();
  });
  await settleUntil(() => document.querySelector(".page .counting") !== null);
  expect(document.querySelector(".page .counting")).toBe(counting);
  expect(counting.textContent).toBe("Count 1");
  expect(opens).toEqual([true, false]);
});

it("opens the tray's Watch Together dialog over the film, the host's controls with End, the panel under what plays, which holds Talk and the volumes (D433 §1, §2)", async () => {
  mounted = await mount(
    withServices(<Player hasPanel onOpenChange={() => undefined} />, hosting()),
  );
  await settleUntil(() => sign() !== null);
  const dialog = await openOverTheFilm();
  await settleUntil(() => buttonWithText(dialog, "End session for everyone") !== undefined);
  expect(dialog.getAttribute("aria-label")).toBe("Watch Together");
  expect(dialog.querySelector("header h2")?.textContent).toBe("Watch Together");
  const controls = dialog.querySelector<HTMLElement>(".watch-together__controls");
  const panel = dialog.querySelector(".counting");
  if (controls === null || panel === null) {
    throw new Error("the dialog lacks the host's controls or the panel");
  }
  // The panel under what plays and the people, as Your sound (D740's slice 6), above End and the
  // debug fold: it stood after them all, a second dialog under the first (the owner, staging,
  // 2026-11-07).
  const plays = controls.querySelector(".together-plays");
  const people = [...controls.querySelectorAll("h3")].find((each) => each.textContent === "People");
  const end = buttonWithText(controls, "End session for everyone");
  if (plays === null || people === undefined || end === undefined) {
    throw new Error("the controls lack what plays, the people or End");
  }
  expect(plays.compareDocumentPosition(panel) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0);
  expect(people.compareDocumentPosition(panel) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0);
  expect(end.compareDocumentPosition(panel) & Node.DOCUMENT_POSITION_PRECEDING).not.toBe(0);
  // The panel's is Talk: over the film the controls draw no Voices ↔ Film slider, which the
  // player's 🔈 carries there (D768 §5).
  expect(controls.querySelector('input[aria-label="Voices ↔ Film"]')).toBeNull();
  expect(controls.querySelector(".voices-balance")).toBeNull();
});

it("ends the session from the dialog over the film, closing it, as the tray's does, the page staying on the film (D433 §3, R25)", async () => {
  const heard: Heard[] = [];
  const opens: boolean[] = [];
  const services = hosting(heard);
  mounted = await mount(
    withServices(<Player hasPanel onOpenChange={(isOpen) => opens.push(isOpen)} />, services),
  );
  await settleUntil(() => sign() !== null);
  const dialog = await openOverTheFilm();
  await settleUntil(() => buttonWithText(dialog, "End session for everyone") !== undefined);
  await click(buttonWithText(dialog, "End session for everyone"));
  await click(buttonWithText(dialog, "End it"));
  await settleUntil(() => heard.some((each) => each.methodAndPath === "DELETE /together/3"));
  await settleUntil(() => document.querySelector("dialog[open]") === null);
  expect(window.sessionStorage.getItem("orpheum.together.host")).toBeNull();
  expect(services.navigation.route()).toEqual({ screen: "play", fileId: 9, start: resumes });
  expect(opens).toEqual([true, false]);
});

it("opens the guest's dialog over the film with the panel and no way back to the film they watch, and closes it as they leave (D433)", async () => {
  const opens: boolean[] = [];
  mounted = await mount(
    withServices(<Player hasPanel onOpenChange={(isOpen) => opens.push(isOpen)} />, guesting()),
  );
  await settleUntil(() => sign() !== null);
  const dialog = await openOverTheFilm();
  expect(dialog.getAttribute("aria-label")).toBe("Watch Together");
  expect(dialog.textContent).not.toContain("Back to the film");
  expect(dialog.textContent).not.toContain("Loading");
  expect(buttonWithText(dialog, "End session for everyone")).toBeUndefined();
  await click(buttonWithText(dialog, "Leave"));
  await settleUntil(() => document.querySelector("dialog[open]") === null);
  expect(opens).toEqual([true, false]);
  expect(sign()).toBeNull();
});

const startLabel = "Watch Together";

/**
 * A Play page whose panel is drawn while this tab hosts, as the host's player draws it
 * (HostPlaysTogether), its overlay told whether the person may start a session.
 */
function PlayerToStartFrom(props: { readonly canStart: boolean }): JSX.Element {
  const isHosting = useMembership(tabStorage, "host") !== undefined;
  return (
    <CanStartTogetherContext value={props.canStart}>
      <div className="page">
        {isHosting ? (
          <TogetherPanel>
            <p className="hosts-panel">The host's panel</p>
          </TogetherPanel>
        ) : null}
      </div>
      <div className="player-overlay">
        <TogetherButton isOverVideo onOpenChange={() => undefined} />
      </div>
    </CanStartTogetherContext>
  );
}

function startSign(): HTMLButtonElement | null {
  return document.querySelector<HTMLButtonElement>(
    `.player-overlay :is(button, [role=button])[aria-label="${startLabel}"]`,
  );
}

it("shows the sign over the film with no session, white, to one who may start a session, and to no one else (D440 §6)", async () => {
  mounted = await mount(withServices(<PlayerToStartFrom canStart />));
  await settleUntil(() => startSign() !== null);
  expect(startSign()?.classList.contains("icon-button--over-video")).toBe(true);
  expect(startSign()?.classList.contains("icon-button--running")).toBe(false);
  mounted.unmount();
  // A role that may not host, or a guest by link, whose page tells nothing: no sign.
  mounted = await mount(withServices(<PlayerToStartFrom canStart={false} />));
  expect(startSign()).toBeNull();
  expect(sign()).toBeNull();
  mounted.unmount();
  // A guest of a session whose panel is not drawn here is offered no second session, as before.
  mounted = await mount(withServices(<PlayerToStartFrom canStart />, guesting()));
  expect(startSign()).toBeNull();
  expect(sign()).toBeNull();
});

it("starts a session from the sign over the film, as the tray does, the dialog opening again over the film as the host's, the new panel moved in (D440 §6)", async () => {
  const heard: Heard[] = [];
  const services = servedBy(
    {
      "POST /together": [
        200,
        {
          sessionId: 3,
          membershipCredential: "host-credential",
          isNew: true,
          details: hostedSession,
        },
      ],
      "GET /together/3": [200, hostedSession],
      "POST /together/3/links": [201, { linkId: 4, secret: "s3cret" }],
    },
    heard,
    "token",
  );
  services.navigation.go({ screen: "play", fileId: 9, start: resumes });
  mounted = await mount(withServices(<PlayerToStartFrom canStart />, services));
  await settleUntil(() => startSign() !== null);
  await act(async () => {
    startSign()?.click();
    await Promise.resolve();
  });
  await settleUntil(() => buttonWithText(document.body, "Invite someone") !== undefined);
  const opened = document.querySelector<HTMLDialogElement>(".player-overlay dialog[open]");
  expect(opened?.getAttribute("aria-label")).toBe("Watch Together");
  // Invite's Make link starts the session (D740's slice 5); Done on its link closes the dialog, the
  // session left on (the owner, 2026-12-17), and the sign opens it again as the host's.
  await click(buttonWithText(document.body, "Invite someone"));
  await enter(document.querySelector(".watch-together__make-link input"), "Grandma");
  await submit(document.querySelector(".watch-together__make-link")?.closest("form"));
  expect(heard.map((each) => each.methodAndPath)).toContain("POST /together");
  await click(buttonWithText(document.body, "Done"));
  expect(document.querySelector(".player-overlay dialog[open]")).toBeNull();
  await settleUntil(() => sign() !== null);
  await act(async () => {
    sign()?.click();
    await Promise.resolve();
  });
  await settleUntil(() => document.querySelector(".player-overlay dialog[open]") !== null);
  const dialog = document.querySelector<HTMLDialogElement>(".player-overlay dialog[open]");
  if (dialog === null) {
    throw new Error("no dialog over the film");
  }
  expect(dialog.getAttribute("aria-label")).toBe("Watch Together");
  await settleUntil(() => buttonWithText(dialog, "End session for everyone") !== undefined);
  // The session's panel is in the dialog, under the host's controls.
  await settleUntil(() => dialog.querySelector(".hosts-panel") !== null);
  expect(dialog.open).toBe(true);
  expect(document.querySelector(".page .hosts-panel")).toBeNull();
  expect(sign()?.classList.contains("icon-button--running")).toBe(true);
  expect(startSign()).toBeNull();
});

it("offers no session to start over the film while this device receives a cast, whose session it plays (D440 §6)", async () => {
  const services = servedBy({ "POST /me/casts/5/accept": [200, { castId: 5 }] }, [], "token");
  const sockets = liveAndSession();
  mounted = await mount(
    withServices(
      <LiveProvider>
        <PlayerToStartFrom canStart />
      </LiveProvider>,
      { ...services, openTogetherSocket: sockets.openSocket },
    ),
  );
  await sockets.live.accept();
  await settleUntil(() => startSign() !== null);
  await sockets.live.say({
    type: "receive",
    receive: {
      castId: 5,
      membershipCredential: "cast",
      fileId: 0,
      itemName: "",
      fromDeviceId: 2,
      fromDeviceName: "Pixel",
    },
  });
  await pressToStartTheCast();
  await settleUntil(() => startSign() === null);
  expect(sign()).toBeNull();
});

const elsewhereLabel = "Watch Together is on, on another of your devices";

function elsewhereSign(): HTMLButtonElement | null {
  return document.querySelector<HTMLButtonElement>(
    `.player-overlay :is(button, [role=button])[aria-label="${elsewhereLabel}"]`,
  );
}

it("says over the film that the session the person hosts is on another device, by its name, and hosts it from here, this tab its host then (D442 §2, D740 §4)", async () => {
  const heard: Heard[] = [];
  const services = servedBy(
    {
      "POST /together/3/host-here": [200, { sessionId: 3, membershipCredential: "moved-here" }],
      "GET /together/3": [200, hostedSession],
    },
    heard,
    "token",
  );
  services.navigation.go({ screen: "play", fileId: 9, start: resumes });
  noteHostedElsewhere({ sessionId: 3, deviceName: "the Mac" });
  mounted = await mount(withServices(<PlayerToStartFrom canStart />, services));
  await settleUntil(() => elsewhereSign() !== null);
  expect(startSign()).toBeNull();
  await act(async () => {
    elsewhereSign()?.click();
    await Promise.resolve();
  });
  await settleUntil(() => buttonWithText(document.body, "Host from here") !== undefined);
  const dialog = document.querySelector<HTMLDialogElement>(".player-overlay dialog[open]");
  if (dialog === null) {
    throw new Error("no dialog over the film");
  }
  expect(dialog.textContent).toContain("Now hosting on the Mac.");
  // Starting another would end the one on the Mac (D372 §8): it is not offered.
  expect(buttonWithText(dialog, "Invite someone")).toBeUndefined();
  await click(buttonWithText(dialog, "Host from here"));
  expect(heard.map((each) => each.methodAndPath)).toContain("POST /together/3/host-here");
  await settleUntil(() => buttonWithText(dialog, "End session for everyone") !== undefined);
  expect(window.sessionStorage.getItem("orpheum.together.host")).toContain("moved-here");
  await settleUntil(() => dialog.querySelector(".hosts-panel") !== null);
  expect(sign()?.classList.contains("icon-button--running")).toBe(true);
  expect(elsewhereSign()).toBeNull();
});

it("says over the film that the part the person has as a guest is on another device, by its name, in a guest's words, and takes it here (D555)", async () => {
  const heard: Heard[] = [];
  const services = servedBy(
    {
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
  mounted = await mount(withServices(<PlayerToStartFrom canStart />, services));
  await settleUntil(() => elsewhereSign() !== null);
  await act(async () => {
    elsewhereSign()?.click();
    await Promise.resolve();
  });
  await settleUntil(() => buttonWithText(document.body, "Move it here") !== undefined);
  const dialog = document.querySelector<HTMLDialogElement>(".player-overlay dialog[open]");
  if (dialog === null) {
    throw new Error("no dialog over the film");
  }
  expect(dialog.textContent).toContain("You're watching together on the Mac.");
  expect(buttonWithText(dialog, "Invite someone")).toBeUndefined();
  await click(buttonWithText(dialog, "Move it here"));
  expect(heard.map((each) => each.methodAndPath)).toContain("POST /together/3/part-here");
  expect(heard.map((each) => each.methodAndPath)).not.toContain("POST /together/3/host-here");
  await settleUntil(() => elsewhereSign() === null);
  expect(window.localStorage.getItem("orpheum.together.viewer")).toContain("moved-here");
});

it("shows no Watch Together sign over the film on the device the session its person hosts is cast to, which is passive and takes no cast over (D446 §4)", async () => {
  const services = servedBy(
    {
      "POST /me/casts/5/accept": [200, { castId: 5 }],
      "GET /me/together": [
        200,
        { sessions: [{ sessionId: 3, memberId: 1, isHost: true, deviceName: "the Mac" }] },
      ],
    },
    [],
    "token",
  );
  const sockets = liveAndSession();
  mounted = await mount(
    withServices(
      <LiveProvider>
        <PlayerToStartFrom canStart />
      </LiveProvider>,
      { ...services, openTogetherSocket: sockets.openSocket },
    ),
  );
  await sockets.live.accept();
  await settleUntil(() => startSign() !== null);
  await sockets.live.say({
    type: "receive",
    receive: {
      castId: 5,
      membershipCredential: "cast",
      fileId: 9,
      itemName: "A film",
      fromDeviceId: 2,
      fromDeviceName: "the Mac",
      togetherCredential: "host-part",
    },
  });
  await pressToStartTheCast();
  await settleUntil(() => startSign() === null);
  expect(document.querySelector(".player-overlay__together")).toBeNull();
  expect(buttonWithText(document.body, "Host from here")).toBeUndefined();
  expect(buttonWithText(document.body, "Move it here")).toBeUndefined();
});

it("offers to move here the part the person took on another device while this page stayed open, as the server says it changed, with no reload", async () => {
  const services = servedBy(
    {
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
        <PlayerToStartFrom canStart />
      </LiveProvider>,
      { ...services, openTogetherSocket: sockets.openSocket },
    ),
  );
  await sockets.live.accept();
  await settleUntil(() => startSign() !== null);
  expect(elsewhereSign()).toBeNull();
  await sockets.live.say({ type: "together" });
  await settleUntil(() => elsewhereSign() !== null);
  await act(async () => {
    elsewhereSign()?.click();
    await Promise.resolve();
  });
  await settleUntil(() => buttonWithText(document.body, "Move it here") !== undefined);
  const dialog = document.querySelector<HTMLDialogElement>(".player-overlay dialog[open]");
  expect(dialog?.textContent).toContain("You're watching together on the Mac.");
  expect(dialog === null ? undefined : buttonWithText(dialog, "Invite someone")).toBeUndefined();
});

it("stops offering to move a session here once the server says the person's part changed and lists it no more, its session ended, with no reload", async () => {
  const services = servedBy({ "GET /me/together": [200, { sessions: [] }] }, [], "token");
  services.navigation.go({ screen: "play", fileId: 9, start: resumes });
  noteHostedElsewhere({ sessionId: 3, deviceName: "the Mac", isGuest: true });
  const sockets = liveAndSession();
  mounted = await mount(
    withServices(
      <LiveProvider>
        <PlayerToStartFrom canStart />
      </LiveProvider>,
      { ...services, openTogetherSocket: sockets.openSocket },
    ),
  );
  await sockets.live.accept();
  await settleUntil(() => elsewhereSign() !== null);
  await sockets.live.say({ type: "together" });
  await settleUntil(() => elsewhereSign() === null);
  expect(startSign()).not.toBeNull();
});
