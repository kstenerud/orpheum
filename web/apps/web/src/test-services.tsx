// SPDX-License-Identifier: MPL-2.0

import { createApi } from "@orpheum/sdk/client";
import type { JSX, ReactNode } from "react";

import { endingFreshnessAtWrites } from "./answer-freshness.ts";
import { browserStorage } from "./browser-storage.ts";
import { createNavigation } from "./navigation.ts";
import type { Place } from "./navigation-held-entries.ts";
import { createSession } from "./session.ts";
import { ServicesContext, type Services } from "./services.ts";

/** The origin a test's place is at. */
export const testOrigin = "http://orpheum.test";

/** A browser's location and history for a test, which keeps every address in its history. */
export interface FakePlace extends Place {
  /** Each address in the history, oldest first, as its path, query and fragment. */
  readonly addresses: readonly string[];
  /** The browser moving back to an address, as its back button does. */
  back(to: string): void;
  /** Each other site's page the app left for (Navigation's leave), oldest first. */
  readonly left: readonly string[];
  /** Each entry's scrollRestoration, in the history's order. */
  readonly restorations: readonly ("auto" | "manual")[];
}

/** A location at the test's origin, which keeps in left each other site's page it leaves for. */
function leavingLocation(left: string[]): FakePlace["location"] & {
  pathname: string;
  search: string;
  hash: string;
} {
  return {
    origin: testOrigin,
    pathname: "/",
    search: "",
    hash: "",
    assign: (url) => {
      left.push(url);
    },
  };
}

/** Shows to at location, an address read against where it stands; the address whole. */
function showAt(location: Place["location"], to: string): string {
  const next = new URL(to, testOrigin + location.pathname);
  Object.assign(location, { pathname: next.pathname, search: next.search, hash: next.hash });
  return next.pathname + next.search + next.hash;
}

/** A place at start, the first address in its history. */
export function fakePlace(start: string): FakePlace {
  const left: string[] = [];
  const location = leavingLocation(left);
  const addresses: string[] = [showAt(location, start)];
  const states: unknown[] = [null];
  const restorations: ("auto" | "manual")[] = ["auto"];
  // The entry shown, which moves back by the history's own back.
  let at = 0;
  let popstate = (): void => undefined;
  const show = (to: string): string => showAt(location, to);
  const step = (to: number): void => {
    if (to !== at && to >= 0 && to < addresses.length) {
      at = to;
      show(addresses[at] ?? "/");
      popstate();
    }
  };
  return {
    location,
    addresses,
    left,
    restorations,
    history: {
      get state() {
        return states[at] ?? null;
      },
      get scrollRestoration() {
        return restorations[at] ?? "auto";
      },
      set scrollRestoration(to) {
        restorations[at] = to;
      },
      back: () => {
        step(at - 1);
      },
      go: (delta) => {
        step(at + delta);
      },
      pushState: (data, _unused, to) => {
        addresses.length = at + 1;
        states.length = at + 1;
        restorations.length = at + 1;
        // A pushed entry starts as the one it is pushed over, as a browser's does.
        restorations.push(restorations[at] ?? "auto");
        addresses.push(show(to));
        states.push(data);
        at += 1;
      },
      replaceState: (data, _unused, to) => {
        addresses[at] = show(to);
        states[at] = data;
      },
    },
    addEventListener: (_type, listener) => {
      popstate = listener;
    },
    back: (to) => {
      show(to);
      popstate();
    },
  };
}

/**
 * A place whose history steps come later, as a browser's do: each back or go waits for settle, and
 * its popstate with it.
 */
export function steppingLater(place: FakePlace): {
  readonly place: Place;
  readonly settle: () => void;
} {
  const queued: (() => void)[] = [];
  const { history } = place;
  return {
    place: {
      location: place.location,
      history: {
        get state() {
          return history.state;
        },
        back: () => {
          queued.push(() => {
            place.history.back();
          });
        },
        go: (delta) => {
          queued.push(() => {
            place.history.go(delta);
          });
        },
        pushState: (data, unused, url) => {
          place.history.pushState(data, unused, url);
        },
        replaceState: (data, unused, url) => {
          place.history.replaceState(data, unused, url);
        },
        get scrollRestoration() {
          return history.scrollRestoration;
        },
        set scrollRestoration(to) {
          history.scrollRestoration = to;
        },
      },
      addEventListener: (type, listener) => {
        place.addEventListener(type, listener);
      },
    },
    settle: () => {
      for (let step = queued.shift(); step !== undefined; step = queued.shift()) {
        step();
      }
    },
  };
}

/**
 * Services for a test render: an API that sends through send (by default nowhere: each request fails
 * at once, as with no network, and never reaches the real one; AGENTS.md rule 16), a session with the
 * token given, and a place at path.
 */
/** A fetch with no network under it: it fails as a browser's does, without looking anything up. */
function noNetwork(): Promise<Response> {
  return Promise.reject(new TypeError("Failed to fetch: a test has no network"));
}

export function testServices(
  token?: string,
  path = "/browse?library=1",
  send?: (request: Request) => Promise<Response>,
): Services {
  const session = createSession(undefined);
  if (token !== undefined) {
    session.signIn(token);
  }
  const navigation = createNavigation(fakePlace(path));
  return {
    api: endingFreshnessAtWrites(
      createApi({
        origin: testOrigin,
        getToken: session.token,
        fetch: send ?? noNetwork,
      }),
    ),
    session,
    navigation,
    playableFormats: () => ({
      videoCodecs: ["hevc-sdr", "h264-sdr"],
      audioCodecs: ["aac-stereo", "aac-multi", "opus", "flac"],
      subtitleFormats: ["ass", "webvtt"],
      containers: ["mp4"],
    }),
    // A socket that never opens, its server having said only that the device casts nothing, so a Play
    // page plays at once rather than after sendingKnownWithinMs, 3 s a test: a test of Watch Together
    // or of casting passes its own stand-in server.
    openTogetherSocket: (listeners) => {
      listeners.onMessage(JSON.stringify({ type: "sending" }));
      return { send: () => undefined, close: () => undefined };
    },
    canFollowAGroup: () => true,
    // No microphone: a test of voice passes its own stand-in devices.
    voiceDevices: () => ({
      openMicrophone: () => Promise.reject(new DOMException("no microphone", "NotFoundError")),
      startCall: () => {
        throw new Error("a test of voice passes its own stand-in devices");
      },
      readMicrophoneLevel: () => 0,
      measureMicrophone: () => ({}),
      prepareToHear: () => undefined,
      isWaitingForATap: () => false,
      subscribeToTapWaiting: () => () => undefined,
      playAtTap: () => undefined,
      microphoneClosed: () => undefined,
      close: () => undefined,
    }),
    fetchMedia: async (url, init) => {
      if (send === undefined) {
        throw new TypeError("Failed to fetch: this test serves no media");
      }
      return await send(new Request(new URL(url, testOrigin), init));
    },
    // The test environment's own storage, which a test seeds and reads through browserStorage too.
    storage: browserStorage(),
  };
}

/**
 * Wraps a tree in test services, with no input layer: a screen hears no keys but its own, as one
 * rendered alone does (input-told.ts). A test of input or focus renders under withInputLayer
 * (test-input-layer.tsx).
 */
export function withServices(tree: ReactNode, services: Services = testServices()): JSX.Element {
  return <ServicesContext value={services}>{tree}</ServicesContext>;
}
