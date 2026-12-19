// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import { noRight, startingTuning } from "@orpheum/sdk";
import "./i18n.ts";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { LiveProvider } from "./live.tsx";
import { createNavigation } from "./navigation.ts";
import { MeContext } from "./signed-in-me.ts";
import {
  buttonNamed,
  buttonWithText,
  click,
  mount,
  servedBy,
  settleUntil,
  type Heard,
  type Mounted,
} from "./test-dom.tsx";
import { directDecision, television } from "./test-fixtures.ts";
import { fakePlace, withServices } from "./test-services.tsx";
import { heldUpright } from "./test-castee.tsx";
import { opened } from "./test-player-menus.tsx";
import { liveAndSession, iceOfSessionOne } from "./test-together.ts";
import { GroupFilmPage } from "./play-group.tsx";

/** The guest's membership of session 1, as their browser keeps it. */
const viewer = { membership: { sessionId: 1, credential: "viewer-credential" } };

const welcome = {
  type: "welcome",
  rights: noRight,
  tuning: startingTuning,
  seq: 1,
  sessionId: 1,
  memberId: 2,
  deviceId: 8,
  group: { state: "playing", positionMs: 70_000, rate: 1, fileId: 5 },
  roster: [
    { id: 1, name: "Karl", isHost: true, devices: [{ id: 3, role: "video", isLeader: true }] },
    { id: 2, name: "Gran", devices: [{ id: 8, role: "video" }] },
  ],
};

beforeEach(() => {
  window.sessionStorage.clear();
  window.localStorage.clear();
  // Held upright, the page draws its menus' row under the film, where the test finds them.
  vi.stubGlobal("matchMedia", heldUpright);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

/**
 * Who the shell read as signed in (MeContext), on device 7 at -200 ms; a page drawn without it reads
 * GET /me, which says the same.
 */
const signedInOnDevice7 = {
  id: 1,
  name: "Gran",
  role: "user",
  isAdmin: false,
  canManageAccount: true,
  canHostWatchTogether: false,
  canLinkTrakt: false,
  hasNoLibrary: false,
  showsDebugTools: false,
  device: { id: 7, name: "Living room TV", soundOffsetMs: -200, dataCaps: {} },
};

/**
 * The group's film on a guest's page, signed in on device 7 when deviceId says so, within the shell's
 * reading of who is signed in unless isAlone; every request it makes in heard.
 */
async function groupFilm(
  deviceId: number | undefined,
  heard: Heard[] = [],
  isAlone = false,
): Promise<Mounted> {
  const devices = [television({ id: 7, isThisDevice: true, soundOffsetMs: -200 })];
  const services = {
    ...servedBy(
      {
        ...iceOfSessionOne,
        "POST /together/playback": [200, directDecision({})],
        "GET /me": [200, signedInOnDevice7],
        "GET /me/devices": [200, { devices }],
        "GET /me/together": [200, { sessions: [] }],
        // The signed-in guest's own sound, sent with their ask (D598 §2).
        "GET /me/preferences": [200, { soundRange: "full", isDialogueBoostOn: false }],
      },
      heard,
      "token",
    ),
    navigation: createNavigation(fakePlace("/play/5")),
  };
  if (deviceId !== undefined) {
    services.session.signIn("token", { deviceId });
  }
  const sockets = liveAndSession(1); // the live connection opens first, the session its page holds after
  const page = (
    <LiveProvider>
      <GroupFilmPage {...viewer} />
    </LiveProvider>
  );
  const me = { state: "loaded", value: signedInOnDevice7 } as const;
  const mounted = await mount(
    withServices(
      isAlone || deviceId === undefined ? (
        page
      ) : (
        <MeContext value={{ me, readMeAgain: () => undefined, keepMe: () => undefined }}>
          {page}
        </MeContext>
      ),
      { ...services, openTogetherSocket: sockets.openSocket },
    ),
  );
  await click(buttonWithText(mounted.container, "Tap to continue"));
  await sockets.live.accept();
  await sockets.session.acceptEach();
  await sockets.session.say(welcome);
  return mounted;
}

/**
 * Opens the guest's Sound menu, where this device's timing is, none of it under the film (the owner,
 * 2026-11-26: "put in their relative submenus").
 */
async function soundMenuOpened(mounted: Mounted): Promise<void> {
  expect(mounted.container.querySelector(".play__sound-delay")).toBeNull();
  await opened(mounted, "Sound");
}

/** What the Sound menu's This device says of the timing: how much earlier the sound plays. */
function earlierBy(ms: number): string {
  return `Sound plays ${String(ms)} ms earlier on this device`;
}

describe("a Watch Together viewer's sound timing (the owner, 2026-11-06)", () => {
  it("starts from the offset kept with the device the viewer is signed in on, as the server gives a guest's playback none", async () => {
    const mounted = await groupFilm(7);
    await soundMenuOpened(mounted);
    await settleUntil(() => mounted.container.textContent.includes(earlierBy(200)));
    expect(buttonNamed(mounted.container, "This device earlier")).toBeDefined();
    mounted.unmount();
  });

  it("takes that offset from who the shell read as signed in, asking for no list of devices (D480 §5)", async () => {
    const heard: Heard[] = [];
    const mounted = await groupFilm(7, heard);
    await soundMenuOpened(mounted);
    await settleUntil(() => mounted.container.textContent.includes(earlierBy(200)));
    const asked = heard.map((each) => each.methodAndPath);
    expect(asked).not.toContain("GET /me/devices");
    expect(asked).not.toContain("GET /me");
    mounted.unmount();
  });

  it("drawn alone, takes it from GET /me's device, still asking for no list of devices", async () => {
    const heard: Heard[] = [];
    const mounted = await groupFilm(7, heard, true);
    await soundMenuOpened(mounted);
    await settleUntil(() => mounted.container.textContent.includes(earlierBy(200)));
    expect(heard.map((each) => each.methodAndPath)).not.toContain("GET /me/devices");
    mounted.unmount();
  });

  it("starts in step for a viewer with no device of their own, who may still move it", async () => {
    const mounted = await groupFilm(undefined);
    await soundMenuOpened(mounted);
    expect(mounted.container.textContent).toContain(
      "Sound plays in step with the picture on this device",
    );
    await click(buttonNamed(mounted.container, "This device earlier"));
    expect(mounted.container.textContent).toContain(earlierBy(50));
    mounted.unmount();
  });
});
