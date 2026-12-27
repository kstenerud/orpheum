// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import { coreProtocolVersion, startingTuning } from "@orpheum/sdk/together";
import "./i18n.ts";

import { act, useState, type JSX } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { resumes, startAt, startPositionMsOf } from "./router.ts";
import { myDevicesKey } from "./accounts.ts";
import { OpenedAsContext } from "./around-file.ts";
import { endCast, type CastFilm } from "./cast.ts";
import { CastTargets } from "./cast-to.tsx";
import { PlayOrSendOn, sendingKnownWithinMs } from "./play-or-send-on.tsx";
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
import { forgetEveryAnswer, rememberAnswer } from "./use-resource.ts";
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

/** A device of the person's, as GET /me/devices lists it. */
function device(id: number, name: string, isThisDevice = false): Record<string, unknown> {
  return {
    id,
    name,
    platform: "web",
    addedAtMs: 0,
    lastUsedAtMs: Date.UTC(2026, 9, 25, 20, 0),
    isSignedIn: true,
    isByCode: false,
    isThisDevice,
  };
}

/** The film playing here as the casting page was reached: film 4, at 61 s. */
/** The Cast menu, opened by a press after the page is drawn, as a person opens it. */
function OpenedLater(): JSX.Element {
  const [isOpen, setIsOpen] = useState(false);
  return isOpen ? (
    <CastTargets film={playingHere} />
  ) : (
    <button
      type="button"
      onClick={() => {
        setIsOpen(true);
      }}
    >
      Open the menu
    </button>
  );
}

const playingHere = (): CastFilm => ({ fileId: 4, start: startAt(61_000) });
const placeOf = ({ start, isTakenBack }: PlayedHereFrom): string =>
  `${String(startPositionMsOf(start))}${isTakenBack === true ? ", taken back" : ""}`;
const playsHere = (): JSX.Element => <p>playing here</p>;

/** The button with text in container, and the element first in it, its mark; throws without them. */
function markedButton(
  container: HTMLElement,
  text: string,
): { readonly button: HTMLElement; readonly mark: Element } {
  const button = buttonWithText(container, text);
  const mark = button?.firstElementChild;
  if (button === undefined || mark === null || mark === undefined) {
    throw new Error(`no button "${text}" with a mark`);
  }
  return { button, mark };
}

describe("setting a cast up (D364 §1, §2; D337 §2)", () => {
  let mounted: Mounted | undefined;
  afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
    window.sessionStorage.clear(); // the mark a test receiving a cast leaves (cast-receiving-mark.ts)
  });

  it("lists the person's other devices open now, and starts a session with the one chosen, moving the film playing here", async () => {
    const heard: Heard[] = [];
    const services = servedBy(
      {
        "GET /me/devices": [
          200,
          {
            devices: [device(1, "Laptop", true), device(2, "Fire TV"), device(3, "Phone, closed")],
          },
        ],
        "POST /me/casts": [
          201,
          { castId: 9, isSender: true, membershipCredential: "sender", receiverName: "Fire TV" },
        ],
      },
      heard,
      "token",
    );
    const sockets = liveAndSession();
    const server = sockets.live;
    mounted = await mount(
      withServices(
        <LiveProvider>
          <CastTargets film={playingHere} />
        </LiveProvider>,
        { ...services, openTogetherSocket: sockets.openSocket },
      ),
    );
    await server.accept();
    expect(server.heard[0]).toEqual(liveHello);
    await server.say({ type: "devices", deviceIds: [1, 2], inFrontDeviceIds: [1, 2] });
    expect(mounted.container.textContent).toContain("Fire TV");
    expect(mounted.container.textContent).not.toContain("Phone, closed");
    expect(buttonWithText(mounted.container, "Laptop")).toBeUndefined();
    await click(buttonWithText(mounted.container, "Fire TV"));
    const cast = heard.find((each) => each.methodAndPath === "POST /me/casts");
    expect(cast?.body).toEqual({ toDeviceId: 2, fileId: 4, positionMs: 61_000 });
    // The receiver is asked once whether to be used (D364 §2), and this page says so till it answers.
    expect(mounted.container.textContent).toContain("Asking Fire TV…");
    await sockets.session.accept();
    expect(sockets.session.heard[0]).toMatchObject({ credential: "sender", role: "panel" });
  });

  it("starts a session with the film paused where it stood paused here (the owner, 2026-11-08)", async () => {
    const heard: Heard[] = [];
    const services = servedBy(
      {
        "GET /me/devices": [200, { devices: [device(1, "Laptop", true), device(2, "Fire TV")] }],
        "POST /me/casts": [201, { castId: 9, isSender: true, membershipCredential: "sender" }],
      },
      heard,
      "token",
    );
    const sockets = liveAndSession();
    mounted = await mount(
      withServices(
        <LiveProvider>
          <CastTargets film={() => ({ ...playingHere(), isPaused: true })} />
        </LiveProvider>,
        { ...services, openTogetherSocket: sockets.openSocket },
      ),
    );
    await sockets.live.accept();
    await sockets.live.say({ type: "devices", deviceIds: [1, 2], inFrontDeviceIds: [1, 2] });
    await click(buttonWithText(mounted.container, "Fire TV"));
    expect(heard.find((each) => each.methodAndPath === "POST /me/casts")?.body).toEqual({
      toDeviceId: 2,
      fileId: 4,
      positionMs: 61_000,
      isPaused: true,
    });
  });

  it("starts a session with nothing playing where no film was playing here (D364 §1)", async () => {
    const heard: Heard[] = [];
    const services = servedBy(
      {
        "GET /me/devices": [200, { devices: [device(1, "Laptop", true), device(2, "Fire TV")] }],
        "POST /me/casts": [201, { castId: 9, isSender: true, membershipCredential: "sender" }],
      },
      heard,
      "token",
    );
    const sockets = liveAndSession();
    mounted = await mount(
      withServices(
        <LiveProvider>
          <CastTargets film={() => undefined} />
        </LiveProvider>,
        { ...services, openTogetherSocket: sockets.openSocket },
      ),
    );
    await sockets.live.accept();
    await sockets.live.say({ type: "devices", deviceIds: [1, 2], inFrontDeviceIds: [1, 2] });
    await click(buttonWithText(mounted.container, "Fire TV"));
    expect(heard.find((each) => each.methodAndPath === "POST /me/casts")?.body).toEqual({
      toDeviceId: 2,
    });
  });

  /** The Laptop casting film 4 to the Fire TV, and what the page then shows and says. */
  async function castToTheTv(heard: Heard[]): Promise<ReturnType<typeof liveAndSession>> {
    const services = servedBy(
      {
        "GET /me/devices": [200, { devices: [device(1, "Laptop", true), device(2, "Fire TV")] }],
        "POST /me/casts": [201, { castId: 9, isSender: true, membershipCredential: "sender" }],
        "POST /me/casts/9/end": [200, { positionMs: 0, isPlaying: false }],
      },
      heard,
      "token",
    );
    const sockets = liveAndSession();
    mounted = await mount(
      withServices(
        <LiveProvider>
          <CastTargets film={playingHere} />
        </LiveProvider>,
        { ...services, openTogetherSocket: sockets.openSocket },
      ),
    );
    await sockets.live.accept();
    await sockets.live.say({ type: "devices", deviceIds: [1, 2], inFrontDeviceIds: [1, 2] });
    await click(buttonWithText(mounted.container, "Fire TV"));
    await sockets.session.accept();
    await sockets.session.say(castWelcome);
    return sockets;
  }

  it("says its receiver declined, offering the devices again (D358 §3)", async () => {
    const sockets = await castToTheTv([]);
    await sockets.session.say({ type: "ended", reason: "declined" });
    expect(mounted?.container.textContent).toContain("Fire TV declined.");
    expect(buttonWithText(mounted!.container, "Fire TV")).toBeDefined(); // to cast again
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
    expect(buttonWithText(mounted!.container, "Fire TV")).toBeDefined(); // to cast again
  });

  it("says the cast is over once the server no longer says this device sends it, lost as it restarted", async () => {
    const sockets = await castToTheTv([]);
    await sockets.live.say({ type: "sending", sending: sendingToTheTv });
    expect(mounted?.container.textContent).toContain("Asking Fire TV…");
    await sockets.live.say({ type: "sending" });
    expect(mounted?.container.textContent).toContain(
      "The cast ended: the server no longer knows it.",
    );
    expect(buttonWithText(mounted!.container, "Fire TV")).toBeDefined(); // to cast again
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

  it("asks for no list of devices on opening while the one the tab holds names each device connected, and reads it again for one it does not (D480 §3)", async () => {
    const heard: Heard[] = [];
    const services = servedBy(
      {
        "GET /me/devices": [
          200,
          { devices: [device(1, "Laptop", true), device(2, "Fire TV"), device(4, "Phone")] },
        ],
      },
      heard,
      "token",
    );
    const sockets = liveAndSession();
    mounted = await mount(
      withServices(
        <LiveProvider>
          <OpenedLater />
        </LiveProvider>,
        { ...services, openTogetherSocket: sockets.openSocket },
      ),
    );
    await sockets.live.accept();
    await sockets.live.say({ type: "devices", deviceIds: [1, 2], inFrontDeviceIds: [1, 2] });
    // The list as the account page, or the menu opened before, left it in the tab.
    rememberAnswer(myDevicesKey, [device(1, "Laptop", true), device(2, "Fire TV")]);
    await click(buttonWithText(mounted.container, "Open the menu"));
    expect(mounted.container.textContent).toContain("Fire TV");
    expect(heard.map((each) => each.methodAndPath)).not.toContain("GET /me/devices");
    await sockets.live.say({ type: "devices", deviceIds: [1, 2, 4], inFrontDeviceIds: [1, 2, 4] });
    await settleUntil(() => mounted?.container.textContent.includes("Phone") === true);
    expect(heard.map((each) => each.methodAndPath)).toContain("GET /me/devices");
    forgetEveryAnswer();
  });

  it("says under Cast to that any device on this network with Orpheum open shows up, when no other device is (D867 §11)", async () => {
    const services = servedBy(
      { "GET /me/devices": [200, { devices: [device(1, "Laptop", true), device(2, "Fire TV")] }] },
      [],
      "token",
    );
    const server = fakeTogetherServer();
    mounted = await mount(
      withServices(
        <LiveProvider>
          <CastTargets film={() => undefined} />
        </LiveProvider>,
        { ...services, openTogetherSocket: server.openSocket },
      ),
    );
    await server.accept();
    await server.say({ type: "devices", deviceIds: [1] });
    expect(mounted.container.textContent).toContain(
      "Any device on this network with Orpheum open will show up here.",
    );
  });

  it("puts before each device the mark of its kind of cast: the laurel, or the Cast icon for a paired Chromecast (D465 §3)", async () => {
    const services = servedBy(
      {
        "GET /me/devices": [
          200,
          {
            devices: [
              device(1, "Laptop", true),
              device(2, "Phone"),
              { ...device(3, "Living room TV"), platform: "chromecast" },
            ],
          },
        ],
      },
      [],
      "token",
    );
    const server = fakeTogetherServer();
    mounted = await mount(
      withServices(
        <LiveProvider>
          <CastTargets film={() => undefined} />
        </LiveProvider>,
        { ...services, openTogetherSocket: server.openSocket },
      ),
    );
    await server.accept();
    await server.say({ type: "devices", deviceIds: [1, 2, 3], inFrontDeviceIds: [1, 2, 3] });
    const phone = markedButton(mounted.container, "Phone");
    const television = markedButton(mounted.container, "Living room TV");
    // The laurel, the favicon's mark, before the phone; Google's Cast icon before the Chromecast.
    expect(phone.mark.getAttribute("src")).toBe("/favicon.svg");
    expect(phone.mark.getAttribute("alt")).toBe("");
    expect(phone.button.querySelector("svg")).toBeNull();
    expect(television.mark.tagName.toLowerCase()).toBe("svg");
    expect(television.mark.getAttribute("class")).toBe("icon cast-kind cast-kind--chromecast");
    expect(television.button.querySelector("img")).toBeNull();
  });

  // The owner's S23 cast to the Mac that hosted the Watch Together session, which ended it (2026-10-30).
  it("lists no device in the Watch Together session its person is in (D384 §3)", async () => {
    const services = servedBy(
      {
        "GET /me/devices": [
          200,
          {
            devices: [
              device(1, "Phone", true),
              { ...device(2, "Mac"), isInYourWatchTogether: true },
              device(3, "Fire TV"),
            ],
          },
        ],
      },
      [],
      "token",
    );
    const server = fakeTogetherServer();
    mounted = await mount(
      withServices(
        <LiveProvider>
          <CastTargets film={() => undefined} />
        </LiveProvider>,
        { ...services, openTogetherSocket: server.openSocket },
      ),
    );
    await server.accept();
    await server.say({ type: "devices", deviceIds: [1, 2, 3], inFrontDeviceIds: [1, 2, 3] });
    expect(buttonWithText(mounted.container, "Fire TV")).toBeDefined();
    expect(mounted.container.textContent).not.toContain("Mac");
  });

  it("lists no device with no Orpheum tab in front, a row its kind and name alone, and a cast to one raced is refused with what to do (D338 §2)", async () => {
    const services = servedBy(
      {
        "GET /me/devices": [
          200,
          { devices: [device(1, "Laptop", true), device(2, "Fire TV"), device(3, "Pixel")] },
        ],
        "POST /me/casts": refusal(409, "conflict"),
      },
      [],
      "token",
    );
    const server = fakeTogetherServer();
    mounted = await mount(
      withServices(
        <LiveProvider>
          <CastTargets film={() => undefined} />
        </LiveProvider>,
        { ...services, openTogetherSocket: server.openSocket },
      ),
    );
    await server.accept();
    await server.say({ type: "devices", deviceIds: [1, 2, 3], inFrontDeviceIds: [1, 3] });
    // The owner, 2026-11-23: "Just show the name and type of anything currently reachable".
    const items = [...mounted.container.querySelectorAll(".cast-to__devices li")].map(
      (item) => item.textContent,
    );
    expect(items).toEqual(["Pixel"]);
    expect(buttonWithText(mounted.container, "Fire TV")).toBeUndefined();
    expect(mounted.container.textContent).not.toContain("Fire TV");
    // The Fire TV said in front as its tab went behind: the server refuses the cast.
    await server.say({ type: "devices", deviceIds: [1, 2, 3], inFrontDeviceIds: [1, 2, 3] });
    await click(buttonWithText(mounted.container, "Fire TV"));
    expect(mounted.container.querySelector("[role=alert]")?.textContent).toBe(
      "Fire TV has no Orpheum tab in front. Bring an Orpheum tab to the front on it, then cast again.",
    );
  });

  it("lists a device receiving a cast, the last cast to it winning (D867 §8)", async () => {
    const services = servedBy(
      {
        "GET /me/devices": [
          200,
          { devices: [device(1, "Laptop", true), device(2, "Fire TV"), device(3, "Pixel")] },
        ],
      },
      [],
      "token",
    );
    const server = fakeTogetherServer();
    mounted = await mount(
      withServices(
        <LiveProvider>
          <CastTargets film={() => undefined} />
        </LiveProvider>,
        { ...services, openTogetherSocket: server.openSocket },
      ),
    );
    await server.accept();
    await server.say({
      type: "devices",
      deviceIds: [1, 2, 3],
      inFrontDeviceIds: [1, 2, 3],
      receivingDeviceIds: [2],
    });
    const items = [...mounted.container.querySelectorAll(".cast-to__devices li")].map(
      (item) => item.textContent,
    );
    expect(items).toEqual(["Fire TV", "Pixel"]);
    expect(buttonWithText(mounted.container, "Fire TV")?.matches(":disabled")).toBe(false);
  });

  // The owner's 11-20 batch, finding 6: the receiver's Cast listed the Mac casting to it, and casting
  // back left each believing it cast to the other.
  it("does not list the device casting to this one, and a cast back to one casting here through others is refused with its name", async () => {
    const services = servedBy(
      {
        "GET /me/devices": [
          200,
          { devices: [device(1, "Linux", true), device(2, "Mac"), device(3, "Pixel")] },
        ],
        "POST /me/casts/5/accept": [200, { castId: 5 }],
        "POST /me/casts": refusal(409, "castingHere"),
      },
      [],
      "token",
    );
    const server = fakeTogetherServer();
    mounted = await mount(
      withServices(
        <LiveProvider>
          <CastTargets film={() => undefined} />
        </LiveProvider>,
        { ...services, openTogetherSocket: server.openSocket },
      ),
    );
    await server.accept();
    await server.say({ type: "devices", deviceIds: [1, 2, 3], inFrontDeviceIds: [1, 2, 3] });
    expect(buttonWithText(mounted.container, "Mac")).toBeDefined();
    await server.say({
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
    expect(buttonWithText(mounted.container, "Mac")).toBeUndefined();
    await click(buttonWithText(mounted.container, "Pixel"));
    expect(mounted.container.querySelector("[role=alert]")?.textContent).toBe(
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
