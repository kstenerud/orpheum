// SPDX-License-Identifier: MPL-2.0

// A Watch Together guest's App, signed in or by link alone, for the tests of their pages
// (play-group-shell.test.tsx, play-group-held.test.tsx).

import { noRight, startingTuning, type OpenTogetherSocket } from "@orpheum/sdk/together";
import type { JSX } from "react";

import { createNavigation } from "./navigation.ts";
import {
  buttonWithText,
  click,
  mount,
  servedBy,
  settleUntil,
  type Answers,
  type Heard,
} from "./test-dom.tsx";
import { directDecision } from "./test-fixtures.ts";
import { fakePlace, withServices, type FakePlace } from "./test-services.tsx";
import { fakeTogetherServer, liveAndSession, iceOfSessionOne } from "./test-together.ts";

/** What session 1 welcomes guest 2, Gran, with: the host Karl beside her, nothing playing. */
export const welcome: Record<string, unknown> = {
  type: "welcome",
  rights: noRight,
  tuning: startingTuning,
  seq: 1,
  sessionId: 1,
  memberId: 2,
  deviceId: 8,
  group: { state: "idle", positionMs: 0, rate: 1, fileId: 0 },
  roster: [
    { id: 1, name: "Karl", isHost: true, devices: [{ id: 3, role: "video" }] },
    { id: 2, name: "Gran", devices: [{ id: 8, role: "video" }] },
  ],
};

/** A signed-in guest's App at address, keeping their membership of session 1; more answered too. */
export function signedInGuest(
  address: string,
  more: Answers = {},
): {
  readonly services: ReturnType<typeof servedBy>;
  readonly sockets: ReturnType<typeof liveAndSession>;
  readonly heard: Heard[];
  /** The browser's place, whose history's back is the browser's own Back. */
  readonly place: FakePlace;
} {
  window.localStorage.setItem(
    "orpheum.together.viewer",
    JSON.stringify({ sessionId: 1, credential: "viewer-credential" }),
  );
  const sockets = liveAndSession(1); // the shell's live connection opens first
  const heard: Heard[] = [];
  const place = fakePlace(address);
  return {
    services: {
      ...servedBy(
        {
          ...iceOfSessionOne,
          "GET /me": [
            200,
            { id: 4, name: "Gran", role: "user", isAdmin: false, rights: ["browse", "signOut"] },
          ],
          "GET /client-settings": [200, {}],
          "GET /me/together": [200, { sessions: [] }],
          // The sheet's Playing, which lists the person's devices with a film open (D872 §1).
          "GET /me/local-devices": [200, { devices: [] }],
          "GET /libraries": [200, { libraries: [] }],
          "GET /home": [200, { continueWatching: [] }],
          "GET /items": [200, { items: [], nextCursor: "" }],
          "POST /together/playback": [200, directDecision({})],
          "GET /me/preferences": [200, { soundRangeMode: "full", isDialogueBoostOn: false }],
          ...more,
        },
        heard,
        "token",
      ),
      navigation: createNavigation(place),
      openTogetherSocket: sockets.openSocket,
    },
    sockets,
    heard,
    place,
  };
}

/**
 * A socket a page opened: the role its hello said, or its last role message since, and whether the
 * page has closed it.
 */
export interface KeptSocket {
  role: string | undefined;
  isClosed: boolean;
}

/** openSocket, keeping each socket it opens, oldest first. */
export function keptSockets(openSocket: OpenTogetherSocket): {
  readonly openSocket: OpenTogetherSocket;
  readonly opened: KeptSocket[];
} {
  const opened: KeptSocket[] = [];
  return {
    opened,
    openSocket: (listeners) => {
      const kept: KeptSocket = { role: undefined, isClosed: false };
      opened.push(kept);
      const socket = openSocket(listeners);
      return {
        send: (text) => {
          const message: unknown = JSON.parse(text);
          if (
            typeof message === "object" &&
            message !== null &&
            ["hello", "role"].includes(String(Reflect.get(message, "type")))
          ) {
            const role: unknown = Reflect.get(message, "role");
            kept.role = typeof role === "string" ? role : "video";
          }
          socket.send(text);
        },
        close: (...closing) => {
          kept.isClosed = true;
          socket.close(...closing);
        },
      };
    },
  };
}

/**
 * A signed-in guest's App on the Play page of film 5, the group's, tapped and connected, its voice
 * attached; its sockets each kept with whether they were closed, the shell's live one first. app is
 * the App (app.tsx), which a test that mounts it imports itself.
 */
export async function onTheGroupsFilm(
  app: JSX.Element,
  more: Answers = {},
): Promise<{
  readonly services: ReturnType<typeof servedBy>;
  readonly sockets: ReturnType<typeof liveAndSession>;
  readonly heard: Heard[];
  readonly place: FakePlace;
  readonly opened: readonly KeptSocket[];
  readonly mounted: Awaited<ReturnType<typeof mount>>;
}> {
  const { services, sockets, heard, place } = signedInGuest("/play/5", more);
  const kept = keptSockets(sockets.openSocket);
  const mounted = await mount(
    withServices(app, { ...services, openTogetherSocket: kept.openSocket }),
  );
  await sockets.live.accept();
  await settleUntil(() => sockets.session.openedCount() > 0); // whose the film is
  await sockets.session.acceptEach();
  const playing = { ...welcome, group: { state: "playing", positionMs: 0, rate: 1, fileId: 5 } };
  await sockets.session.say(playing);
  const { container } = mounted;
  await settleUntil(() => buttonWithText(container, "Tap to continue") !== undefined);
  await click(buttonWithText(container, "Tap to continue"));
  await sockets.session.acceptEach();
  await sockets.session.say(playing);
  // Heard from the start: the voice takes calls on the page's own device, which plays and talks.
  await settleUntil(() => kept.opened[1]?.role === "both");
  await sockets.session.acceptEach();
  return { services, sockets, heard, place, opened: kept.opened, mounted };
}

/** A guest by link alone's App at address, keeping their membership of session 1. */
export function linkGuest(address: string): {
  readonly services: ReturnType<typeof servedBy>;
  readonly server: ReturnType<typeof fakeTogetherServer>;
} {
  window.localStorage.setItem(
    "orpheum.together.viewer",
    JSON.stringify({ sessionId: 1, credential: "viewer-credential" }),
  );
  const server = fakeTogetherServer(); // signed in to nothing: no live connection of the app's
  return {
    services: {
      ...servedBy({ ...iceOfSessionOne, "POST /together/playback": [200, directDecision({})] }),
      navigation: createNavigation(fakePlace(address)),
      openTogetherSocket: server.openSocket,
    },
    server,
  };
}
