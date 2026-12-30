// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import { coreProtocolVersion, startingTuning } from "@orpheum/sdk/together";
import "./i18n.ts";

import { act, type JSX } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { resumes, startAt, startPositionMsOf } from "./router.ts";
import { OpenedAsContext } from "./around-file.ts";
import { endCast, type CastFilm } from "./cast.ts";
import type { LocalDevice } from "./my-playing.ts";
import {
  castToDevice,
  deviceRow,
  idleDevice,
  LocalDevicesShown,
  localDevicesAnswer,
} from "./test-local-devices.tsx";
import { PlayOrSendOn } from "./play-or-send-on.tsx";
import { sendingKnownWithinMs } from "./play-or-send-on-hooks.ts";
import { LiveProvider } from "./live.tsx";
import {
  buttonWithText,
  click,
  mount,
  refusal,
  servedBy,
  settleUntil,
  type Heard,
  type Mounted,
  pressToStartTheCast,
} from "./test-dom.tsx";
import { withServices } from "./test-services.tsx";
import { fakeTogetherServer, liveAndSession, type FakeTogetherServer } from "./test-together.ts";
import type { PlayedHereFrom } from "./play-opened.ts";

/** The hello a signed-in page opens its live channel with (D416 §11), named (D675 §6), no build named. */
const signedInHello = { protocolVersion: coreProtocolVersion, type: "hello", channel: "live" };
const liveHello = { ...signedInHello, sessionToken: "token", name: "orpheum-web" };

/** A cast's session of one welcoming a device, nothing on yet. */
const castWelcome = {
  type: "welcome",
  tuning: startingTuning,
  seq: 1,
  sessionId: 9,
  memberId: 2,
  deviceId: 7,
  isHost: true,
  rights: { canPlayPause: true, canSeek: true, canNext: false },
  group: { state: "idle", positionMs: 0, rate: 1, fileId: 0 },
  roster: [],
};

/** The cast the Laptop sends to the Fire TV, as the live connection says it (D364 §6). */
const sendingToTheTv = {
  castId: 9,
  receiverDeviceId: 2,
  receiverName: "Fire TV",
  fileId: 4,
  itemName: "Metropolis",
  durationMs: 0,
  isAccepted: false,
};

/** This device, the Laptop, as GET /me/local-devices lists it. */
const laptop: LocalDevice = { ...idleDevice(1, "Laptop"), isThisDevice: true };

const playingHere = (): CastFilm => ({ fileId: 4, start: startAt(61_000) });
const placeOf = ({ start, isTakenBack }: PlayedHereFrom): string =>
  `${String(startPositionMsOf(start))}${isTakenBack === true ? ", taken back" : ""}`;
const playsHere = (): JSX.Element => <p>playing here</p>;

/** The mark before the name of the row of the device named name: its kind's icon (§1.1). */
function kindMarkOf(name: string): Element | null | undefined {
  return [...document.body.querySelectorAll(".local-devices__row")]
    .find((each) => each.querySelector(".local-devices__name")?.lastChild?.textContent === name)
    ?.querySelector(".local-devices__kind")?.firstElementChild;
}

describe("setting a cast up (D364 §1, §2; D337 §2; D875 §3)", () => {
  let mounted: Mounted | undefined;
  afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
    window.sessionStorage.clear(); // the mark a test receiving a cast leaves (cast-receiving-mark.ts)
  });

  /** Local devices drawn here sending film, the core answering routes, connected. */
  async function shown(
    routes: Parameters<typeof servedBy>[0],
    heard: Heard[],
    film: () => CastFilm | undefined,
  ): Promise<ReturnType<typeof liveAndSession>> {
    const sockets = liveAndSession();
    mounted = await mount(
      withServices(
        <LiveProvider>
          <LocalDevicesShown film={film} />
        </LiveProvider>,
        { ...servedBy(routes, heard, "token"), openTogetherSocket: sockets.openSocket },
      ),
    );
    await sockets.live.accept();
    await sockets.live.say({ type: "welcome" });
    return sockets;
  }

  it("lists the person's devices on this network, and starts a session with one the core says can be cast to, moving the film playing here", async () => {
    const heard: Heard[] = [];
    const sockets = await shown(
      {
        ...localDevicesAnswer([laptop, idleDevice(2, "Fire TV"), idleDevice(3, "Phone", false)]),
        "POST /me/casts": [
          201,
          { castId: 9, isSender: true, membershipCredential: "sender", receiverName: "Fire TV" },
        ],
      },
      heard,
      playingHere,
    );
    expect(sockets.live.heard[0]).toEqual(liveHello);
    await settleUntil(() => deviceRow("Fire TV") !== undefined);
    expect(mounted?.container.textContent).toContain("Phone");
    expect(deviceRow("Phone")).toBeUndefined(); // nothing to offer: a row, not a button
    await castToDevice("Fire TV");
    const cast = heard.find((each) => each.methodAndPath === "POST /me/casts");
    expect(cast?.body).toEqual({ toDeviceId: 2, fileId: 4, positionMs: 61_000 });
    // The receiver is asked once whether to be used (D364 §2), and this page says so till it answers.
    expect(mounted?.container.textContent).toContain("Asking Fire TV…");
    await sockets.session.accept();
    expect(sockets.session.heard[0]).toMatchObject({ credential: "sender", role: "panel" });
  });

  it("starts a session with the film paused where it stood paused here (the owner, 2026-11-08)", async () => {
    const heard: Heard[] = [];
    await shown(
      {
        ...localDevicesAnswer([laptop, idleDevice(2, "Fire TV")]),
        "POST /me/casts": [201, { castId: 9, isSender: true, membershipCredential: "sender" }],
      },
      heard,
      () => ({ ...playingHere(), isPaused: true }),
    );
    await castToDevice("Fire TV");
    expect(heard.find((each) => each.methodAndPath === "POST /me/casts")?.body).toEqual({
      toDeviceId: 2,
      fileId: 4,
      positionMs: 61_000,
      isPaused: true,
    });
  });

  it("starts a session with nothing playing where no film was playing here (D364 §1)", async () => {
    const heard: Heard[] = [];
    await shown(
      {
        ...localDevicesAnswer([laptop, idleDevice(2, "Fire TV")]),
        "POST /me/casts": [201, { castId: 9, isSender: true, membershipCredential: "sender" }],
      },
      heard,
      () => undefined,
    );
    await castToDevice("Fire TV");
    expect(heard.find((each) => each.methodAndPath === "POST /me/casts")?.body).toEqual({
      toDeviceId: 2,
    });
  });

  /** The Laptop casting film 4 to the Fire TV, and what the page then shows and says. */
  async function castToTheTv(heard: Heard[]): Promise<ReturnType<typeof liveAndSession>> {
    const sockets = await shown(
      {
        ...localDevicesAnswer([laptop, idleDevice(2, "Fire TV")]),
        "POST /me/casts": [201, { castId: 9, isSender: true, membershipCredential: "sender" }],
        "POST /me/casts/9/end": [200, { positionMs: 0, isPlaying: false }],
      },
      heard,
      playingHere,
    );
    await castToDevice("Fire TV");
    await sockets.session.accept();
    await sockets.session.say(castWelcome);
    return sockets;
  }

  it("says its receiver declined, offering the devices again (D358 §3)", async () => {
    const sockets = await castToTheTv([]);
    await sockets.session.say({ type: "ended", reason: "declined" });
    expect(mounted?.container.textContent).toContain("Fire TV declined.");
    expect(deviceRow("Fire TV")).toBeDefined(); // to cast again
  });

  // The owner, 2026-11-03: the phone stayed asking, with no way out, for a cast the server had lost.
  it("cancels the casting request while its receiver is asked, offering the devices again", async () => {
    const heard: Heard[] = [];
    await castToTheTv(heard);
    await click(buttonWithText(mounted!.container, "Cancel casting request"));
    expect(heard.find((each) => each.methodAndPath === "POST /me/casts/9/end")?.body).toEqual({
      reason: "stopped",
    });
    expect(mounted?.container.textContent).toContain(
      "You cancelled the casting request to Fire TV.",
    );
    expect(mounted?.container.textContent).not.toContain("Asking Fire TV…");
    expect(deviceRow("Fire TV")).toBeDefined(); // to cast again
  });

  it("says the cast is over once the server no longer says this device sends it, lost as it restarted", async () => {
    const sockets = await castToTheTv([]);
    await sockets.live.say({ type: "sending", sending: sendingToTheTv });
    expect(mounted?.container.textContent).toContain("Asking Fire TV…");
    await sockets.live.say({ type: "sending" });
    expect(mounted?.container.textContent).toContain(
      "The cast ended: the server no longer knows it.",
    );
    expect(deviceRow("Fire TV")).toBeDefined(); // to cast again
  });

  it("says nothing more once its receiver said Use, the casting page showing the session (D364 §2)", async () => {
    const sockets = await castToTheTv([]);
    await sockets.live.say({ type: "sending", sending: { ...sendingToTheTv, isAccepted: true } });
    await sockets.session.say({ type: "ended", reason: "stopped" });
    expect(mounted?.container.textContent).not.toContain("ended before it started");
  });

  // A guest's cast moves into their part before Use (D555 §2); the 2026-12-27 walk saw it play twice.
  it("waits on as the cast's own session is let go for the part it moved to", async () => {
    const sockets = await castToTheTv([]);
    await sockets.session.say({ type: "ended", reason: "castMoved" });
    expect(mounted?.container.textContent).not.toContain("ended before it started");
    expect(mounted?.container.textContent).toContain("Asking Fire TV…");
  });

  it("says its receiver did not answer, as it says or after 30 s, whatever the receiver (D358 §4, D752 §12)", async () => {
    const said = await castToTheTv([]);
    await said.session.say({ type: "ended", reason: "unanswered" });
    expect(mounted?.container.textContent).toContain("Fire TV did not answer.");
    mounted?.unmount();
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"], shouldAdvanceTime: true });
    try {
      const heard: Heard[] = [];
      await castToTheTv(heard);
      await act(async () => {
        vi.advanceTimersByTime(29_000);
        await Promise.resolve();
      });
      expect(mounted?.container.textContent).toContain("Asking Fire TV…");
      await act(async () => {
        vi.advanceTimersByTime(1_000);
        await new Promise((resolve) => setTimeout(resolve, 0));
      });
      expect(mounted?.container.textContent).toContain("Fire TV did not answer.");
      expect(heard.find((each) => each.methodAndPath === "POST /me/casts/9/end")?.body).toEqual({
        reason: "unanswered",
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it("says that any device on this network with Orpheum open and signed in shows up, when no other device is (D875 §9)", async () => {
    await shown(localDevicesAnswer([laptop]), [], () => undefined);
    await settleUntil(() => mounted?.container.textContent.includes("Any device") === true);
    expect(mounted?.container.textContent).toContain(
      "Any device on this network that has Orpheum open and is signed in as you will show up here.",
    );
  });

  it("puts before each device the icon of its kind: the laurel, or the Cast icon for a Chromecast (D465 §3; plans/local-devices.md §1.1)", async () => {
    await shown(
      localDevicesAnswer([
        laptop,
        idleDevice(2, "Phone"),
        { ...idleDevice(3, "Living room TV"), kind: "googleCast" },
      ]),
      [],
      () => undefined,
    );
    await settleUntil(() => kindMarkOf("Living room TV") !== undefined);
    const phone = kindMarkOf("Phone");
    const television = kindMarkOf("Living room TV");
    // The laurel, the favicon's mark, before the phone; Google's Cast icon before the Chromecast.
    expect(phone?.getAttribute("src")).toBe("/favicon.svg");
    expect(phone?.getAttribute("alt")).toBe("");
    expect(television?.tagName.toLowerCase()).toBe("svg");
    expect(television?.getAttribute("class")).toBe("icon cast-kind cast-kind--chromecast");
  });

  it("says what to do as a cast to a device whose Orpheum tab went behind is refused (D338 §2)", async () => {
    await shown(
      {
        ...localDevicesAnswer([laptop, idleDevice(2, "Fire TV")]),
        "POST /me/casts": refusal(409, "conflict"),
      },
      [],
      () => undefined,
    );
    await castToDevice("Fire TV");
    expect(mounted?.container.querySelector("[role=alert]")?.textContent).toBe(
      "Fire TV has no Orpheum tab in front. Bring an Orpheum tab to the front on it, then cast again.",
    );
  });

  // The owner's 11-20 batch, finding 6: casting back to the Mac casting here left each believing it
  // cast to the other. Which devices can be cast to is the core's word now (canCastTo, D875 §7).
  it("names the device a cast back to one casting here through others is refused for", async () => {
    const sockets = await shown(
      {
        ...localDevicesAnswer([
          { ...idleDevice(1, "Linux"), isThisDevice: true },
          idleDevice(2, "Mac", false),
          idleDevice(3, "Pixel"),
        ]),
        "POST /me/casts/5/accept": [200, { castId: 5 }],
        "POST /me/casts": refusal(409, "castingHere"),
      },
      [],
      () => undefined,
    );
    await sockets.live.say({
      type: "receive",
      receive: {
        castId: 5,
        membershipCredential: "cast",
        fileId: 0,
        itemName: "",
        fromDeviceId: 2,
        fromDeviceName: "Mac",
      },
    });
    await pressToStartTheCast();
    await castToDevice("Pixel");
    expect(mounted?.container.querySelector("[role=alert]")?.textContent).toBe(
      "Pixel is casting to this device, so this device cannot cast to it. Stop that cast on Pixel first.",
    );
  });

  it("says in its hello and as the tab moves whether its tab is in front (D338 §2)", async () => {
    const services = servedBy({}, [], "token");
    const server = fakeTogetherServer();
    let visibility: DocumentVisibilityState = "hidden";
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      get: () => visibility,
    });
    try {
      mounted = await mount(
        withServices(<LiveProvider>{null}</LiveProvider>, {
          ...services,
          openTogetherSocket: server.openSocket,
        }),
      );
      await server.accept();
      expect(server.heard[0]).toEqual({ ...liveHello, isBehind: true });
      visibility = "visible";
      document.dispatchEvent(new Event("visibilitychange"));
      expect(server.heard.at(-1)).toEqual({ type: "front" });
    } finally {
      delete (document as { visibilityState?: unknown }).visibilityState;
    }
  });
});

describe("a film played on a device that casts (D364 §3, §4; D384 §2)", () => {
  let mounted: Mounted | undefined;
  afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
  });

  /** The cast this device sends, as GET /me/casts lists it, its session's credential the remote's. */
  const listed = {
    castId: 9,
    isSender: true,
    fileId: 8,
    itemId: 2,
    itemName: "Metropolis",
    durationMs: 600_000,
    senderDeviceId: 1,
    senderName: "Pixel",
    receiverDeviceId: 2,
    receiverName: "Fire TV",
    membershipCredential: "remote",
  };

  /** Item 2, the cast's film, as GET /items/2 has it: the remote's way up names it. */
  const metropolis = {
    id: 2,
    kind: "film",
    name: "Metropolis",
    identificationState: "identified",
    art: {},
    versions: [],
    extras: [],
  };

  /** The Play page over the castee: its heading names the cast's film, its sign where it plays. */
  async function shownAsRemote(): Promise<void> {
    const page = mounted!.container;
    const wayUp = (): string | undefined =>
      page.querySelector(".castee-play h1.castee-play__said")?.textContent ?? undefined;
    await settleUntil(() => wayUp() !== undefined);
    expect(wayUp()).toBe("Metropolis");
    expect(page.querySelector(".castee-play h2")?.textContent).toBe("On: Fire TV");
  }

  /**
   * The Play page's film 8, from 30 s, on a device whose live connection says what it sends; the page
   * shows where its film plays here from. The page plays it as the title openedAs, where given.
   */
  async function playOn(
    heard: Heard[],
    sending: Readonly<Record<string, unknown>> | undefined,
    { shouldPlayHere = false, openedAs }: { shouldPlayHere?: boolean; openedAs?: number } = {},
  ): Promise<
    ReturnType<typeof servedBy> & { readonly sockets: ReturnType<typeof liveAndSession> }
  > {
    const services = servedBy(
      {
        "POST /me/casts/9/play": [200, { castId: 9, isSender: true }],
        "POST /me/casts/9/end": [500, {}],
        "GET /me/casts": [200, { casts: [listed] }],
        "GET /files/8/up-next": [200, {}],
        "GET /files/8/trickplay": [404, {}],
        "GET /files/4/up-next": [200, {}],
        "GET /files/4/trickplay": [404, {}],
        "GET /items/2": [200, metropolis],
        "GET /files/8/segments": [200, { segments: [] }],
        "GET /files/4/segments": [200, { segments: [] }],
      },
      heard,
      "token",
    );
    const sockets = liveAndSession();
    mounted = await mount(
      withServices(
        <OpenedAsContext value={openedAs}>
          <LiveProvider>
            <PlayOrSendOn
              fileId={8}
              start={startAt(30_000)}
              shouldPlayHere={shouldPlayHere}
              playHere={(from) => <p>{`playing here from ${placeOf(from)}`}</p>}
            />
          </LiveProvider>
        </OpenedAsContext>,
        { ...services, openTogetherSocket: sockets.openSocket },
      ),
    );
    await sockets.live.accept();
    await sockets.live.say(
      sending === undefined ? { type: "sending" } : { type: "sending", sending },
    );
    return { ...services, sockets };
  }

  /** The cast's session as its remote joins it: the receiver's film paused at 61 s. */
  async function remoteJoined(session: FakeTogetherServer): Promise<void> {
    await session.accept();
    await session.say({
      ...castWelcome,
      seq: 3,
      deviceId: 5,
      group: { state: "paused", positionMs: 61_000, rate: 1, fileId: 8 },
    });
  }

  it("goes on to the receiver, from where it was to start, the page staying where it is as the cast's remote", async () => {
    const heard: Heard[] = [];
    const services = await playOn(heard, { ...sendingToTheTv, isAccepted: true });
    expect(heard.find((each) => each.methodAndPath === "POST /me/casts/9/play")?.body).toEqual({
      fileId: 8,
      positionMs: 30_000,
    });
    await services.sockets.live.say({
      type: "sending",
      sending: { ...sendingToTheTv, fileId: 8, isAccepted: true },
    });
    expect(services.navigation.route()).toEqual({ screen: "browse", library: 1 });
    await shownAsRemote();
    expect(mounted?.container.textContent).not.toContain("playing here");
  });

  // One file's bytes filed as a film and as an episode play as the title they were opened from
  // (B0 question 20): the receiver plays the page's file as that title, not as the file's first.
  it("goes on to the receiver as the title the page's film was opened from", async () => {
    const heard: Heard[] = [];
    await playOn(heard, { ...sendingToTheTv, isAccepted: true }, { openedAs: 12 });
    expect(heard.find((each) => each.methodAndPath === "POST /me/casts/9/play")?.body).toEqual({
      fileId: 8,
      itemId: 12,
      positionMs: 30_000,
    });
  });

  it("plays here where the device casts nothing, its receiver has not said Use, or the remote said to play here", async () => {
    for (const [sending, shouldPlayHere] of [
      [undefined, false],
      [sendingToTheTv, false],
      [{ ...sendingToTheTv, isAccepted: true }, true],
    ] as const) {
      const heard: Heard[] = [];
      await playOn(heard, sending, { shouldPlayHere });
      expect(mounted?.container.textContent).toContain("playing here from 30000");
      expect(heard).toEqual([]);
      mounted?.unmount();
      mounted = undefined;
    }
  });

  // The owner's S23, 2026-10-30: a cast left the page cast from for a casting page of its own.
  it("becomes the cast's remote as a cast started over the page takes its film, and plays it here again from where the receiver stood as the cast is stopped", async () => {
    const heard: Heard[] = [];
    const { api, sockets } = await playOn(heard, undefined);
    expect(mounted?.container.textContent).toContain("playing here from 30000");
    await sockets.live.say({
      type: "sending",
      sending: { ...sendingToTheTv, fileId: 8, isAccepted: true },
    });
    await remoteJoined(sockets.session);
    await shownAsRemote();
    expect(mounted?.container.textContent).not.toContain("playing here");
    expect(heard.some((each) => each.methodAndPath === "POST /me/casts/9/play")).toBe(false);
    // This tab's own Stop, its answer failed: only that takes the film over at once (D552 §4).
    await endCast(api, 9, "stopped").catch(() => undefined);
    await sockets.session.say({ type: "ended", reason: "stopped" });
    await sockets.live.say({ type: "sending" });
    await settleUntil(
      () => mounted?.container.textContent.includes("playing here from 61000") === true,
    );
    expect(mounted?.container.textContent).toContain("playing here from 61000, taken back"); // D633
  });

  it("plays here at once with the test services' own stand-in socket, which says the device casts nothing", async () => {
    mounted = await mount(
      withServices(
        <LiveProvider>
          <PlayOrSendOn fileId={8} start={resumes} shouldPlayHere={false} playHere={playsHere} />
        </LiveProvider>,
        servedBy({}, [], "token"),
      ),
    );
    expect(mounted.container.textContent).toContain("playing here");
  });

  it("plays here once the server has not said what the device sends within a few seconds", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"], shouldAdvanceTime: true });
    try {
      const server = fakeTogetherServer();
      mounted = await mount(
        withServices(
          <LiveProvider>
            <PlayOrSendOn fileId={8} start={resumes} shouldPlayHere={false} playHere={playsHere} />
          </LiveProvider>,
          { ...servedBy({}, [], "token"), openTogetherSocket: server.openSocket },
        ),
      );
      expect(mounted.container.textContent).not.toContain("playing here");
      await act(async () => {
        vi.advanceTimersByTime(sendingKnownWithinMs);
        await Promise.resolve();
      });
      expect(mounted.container.textContent).toContain("playing here");
    } finally {
      vi.useRealTimers();
    }
  });
});
