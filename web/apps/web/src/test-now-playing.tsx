// SPDX-License-Identifier: MPL-2.0

// The bar of what plays mounted for a test, shared by its tests (now-playing.test.tsx,
// now-playing-guest.test.tsx). The bar itself, and the casts kept beside it (CastsKeptOnEveryPage),
// are the test's to import: a shared helper loads no lazily loaded screen (home-imports.test.ts).

import type { ReactNode } from "react";

import { LiveProvider } from "./live.tsx";
import { cast, filmReads, welcome } from "./test-castee.tsx";
import { mount, servedBy, type Answers, type Heard, type Mounted } from "./test-dom.tsx";
import { withServices } from "./test-services.tsx";
import { liveAndSession } from "./test-together.ts";

/** The session this tab hosts, as GET /together/7 has it: film 4 on, by its name. */
const hostedSession = {
  sessionId: 7,
  links: [],
  members: [{ id: 2, name: "owner", isHost: true, devices: [] }],
  fileId: 4,
  titleName: "Metropolis",
  durationMs: 600_000,
};

/** The session's roster with a guest in it, beside its host. */
export const withAGuest = [
  { id: 2, name: "owner", isHost: true, devices: [] },
  { id: 3, name: "Ada", isHost: false, devices: [] },
] as const;

/** What the session's group plays: film 4, named by the group for every member (D762). */
export const namedFilm: typeof welcome.group & {
  readonly filmName: string;
  readonly durationMs: number;
} = { ...welcome.group, filmName: "Metropolis", durationMs: 600_000 };

/** The welcome of guest 3 in session 8, the host's group playing. */
export const guestsWelcome: Omit<typeof welcome, "roster"> & {
  readonly isHost: boolean;
  readonly roster: typeof withAGuest;
} = {
  ...welcome,
  sessionId: 8,
  memberId: 3,
  isHost: false,
  roster: withAGuest,
};

/** A placed bar: its mount, its services, its sockets and what it asked. */
export interface PlacedBar {
  readonly mounted: Mounted;
  readonly services: ReturnType<typeof servedBy>;
  readonly sockets: ReturnType<typeof liveAndSession>;
  readonly heard: Heard[];
}

/**
 * The frame's place for the bar (CastsKeptOnEveryPage and NowPlayingPlace, as the test draws them) on a page whose live
 * connection has opened; what it asked.
 */
export async function placeBar(
  bar: ReactNode,
  answers: Answers = {},
  page: ReactNode = null,
): Promise<PlacedBar> {
  const heard: Heard[] = [];
  const services = servedBy(
    {
      "GET /me/casts": [200, { casts: [cast] }],
      "GET /me/devices": [200, { devices: [] }],
      "GET /together/7": [200, hostedSession],
      "GET /files/4/up-next": [200, {}],
      ...filmReads,
      ...answers,
    },
    heard,
    "token",
  );
  const sockets = liveAndSession();
  const mounted = await mount(
    withServices(
      <LiveProvider>
        {bar}
        {page}
      </LiveProvider>,
      { ...services, openTogetherSocket: sockets.openSocket },
    ),
  );
  await sockets.live.accept();
  await sockets.live.say({ type: "devices", deviceIds: [1, 2] });
  return { mounted, services, sockets, heard };
}

/** The bar in mounted, or an empty element where none is drawn. */
export function barIn(mounted: Mounted | undefined): HTMLElement {
  return (
    mounted?.container.querySelector<HTMLElement>(".now-playing") ?? document.createElement("div")
  );
}

/** Whether heard holds a request of methodAndPath. */
export function asked(heard: readonly Heard[], methodAndPath: string): boolean {
  return heard.some((each) => each.methodAndPath === methodAndPath);
}
