// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import type { JSX } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { resumes, type Route } from "./router.ts";
import { sessionAirPlayGrants } from "./airplay.ts";
import { offerAirPlayHere } from "./airplay-here.ts";
import { PlayingOn } from "./cast-dialog.tsx";
import { LiveProvider } from "./live.tsx";
import { CastingLeft } from "./old-addresses.tsx";
import {
  buttonWithText,
  click,
  mount,
  refusal,
  servedBy,
  type Answers,
  type Heard,
  type Mounted,
} from "./test-dom.tsx";
import { withServices } from "./test-services.tsx";
import { fakeTogetherServer } from "./test-together.ts";
import { useLive } from "./page-live.ts";
import { LinkGuestsCastContext } from "./play-guest.ts";

/** The cast this device sends, as the live connection says it, its receiver having said Use. */
const sending = {
  castId: 9,
  receiverDeviceId: 2,
  receiverName: "Fire TV",
  fileId: 4,
  itemName: "Metropolis",
  durationMs: 0,
  isAccepted: true,
};

describe("the session sheet's Playing on (D752 §4)", () => {
  let mounted: Mounted | undefined;
  afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
  });

  /** Playing on as element draws it, its live connection open, the page under it at route. */
  async function drawn(
    element: JSX.Element,
    answers: Answers = {},
    under: { readonly route?: Route; readonly heard?: Heard[] } = {},
  ): Promise<ReturnType<typeof fakeTogetherServer>> {
    const { route = { screen: "play", fileId: 4, start: resumes }, heard = [] } = under;
    const live = fakeTogetherServer();
    const services = servedBy(
      { "GET /me/devices": [200, { devices: [] }], ...answers },
      heard,
      "token",
    );
    services.navigation.go(route);
    mounted = await mount(
      withServices(<LiveProvider>{element}</LiveProvider>, {
        ...services,
        openTogetherSocket: live.openSocket,
      }),
    );
    await live.accept();
    return live;
  }

  /** Playing on over film 4's Play page, its live connection open; what it was told of closing. */
  async function opened(answers: Answers = {}): Promise<{
    readonly live: ReturnType<typeof fakeTogetherServer>;
    readonly onClose: ReturnType<typeof vi.fn>;
  }> {
    const onClose = vi.fn();
    const live = await drawn(<PlayingOn onClose={onClose} />, answers);
    return { live, onClose };
  }

  // A screen nobody answered left the sheet saying Playing on while the film waited here
  // (the UI revamp's measurement, 2026-12-20): until the receiver takes it, it plays here.
  it("says Playing on in the session sheet only once the receiver takes the cast, the asking until then", async () => {
    const { live } = await opened();
    await live.say({ type: "sending", sending: { ...sending, isAccepted: false } });
    expect(document.querySelector("#cast-on-heading")).toBeNull();
    expect(document.body.textContent).toContain("Asking Fire TV…");
    expect(document.body.textContent).not.toContain("Playing on");
    await live.say({ type: "sending", sending });
    expect(document.querySelector("#cast-on-heading")?.textContent).toBe("Playing on Fire TV");
  });

  it("names its first choice This device, and This TV on a television (D740's board 44)", async () => {
    const { live } = await opened();
    await live.say({ type: "sending" });
    const firstName = (): string | null | undefined =>
      document.querySelector(".cast-picker__name")?.textContent;
    expect(firstName()).toBe("This device");
    mounted?.unmount();
    vi.spyOn(Navigator.prototype, "userAgent", "get").mockReturnValue(
      "Mozilla/5.0 (Web0S; Linux/SmartTV) AppleWebKit/537.36 Chrome/87.0.4280.88 Safari/537.36",
    );
    try {
      const again = await opened();
      await again.live.say({ type: "sending" });
      expect(firstName()).toBe("This TV");
    } finally {
      vi.restoreAllMocks();
    }
  });

  it("says its first choice plays in this window, and on this TV on a television, where nothing plays yet (D740's slice 12)", async () => {
    const firstWhat = async (): Promise<string | null | undefined> => {
      const live = await drawn(<PlayingOn onClose={vi.fn()} />, {}, { route: { screen: "home" } });
      await live.say({ type: "sending" });
      const what = document.querySelector(".cast-picker__what")?.textContent;
      mounted?.unmount();
      mounted = undefined;
      return what;
    };
    expect(await firstWhat()).toBe("Plays here, in this window");
    vi.spyOn(Navigator.prototype, "userAgent", "get").mockReturnValue(
      "Mozilla/5.0 (Web0S; Linux/SmartTV) AppleWebKit/537.36 Chrome/87.0.4280.88 Safari/537.36",
    );
    try {
      expect(await firstWhat()).toBe("Plays here, on this TV");
    } finally {
      vi.restoreAllMocks();
    }
  });

  // One file's bytes filed as a film and as an episode play as the title they were opened from
  // (B0 question 20): a cast started from it plays the Play page's file as its route's title.
  it("starts a cast of the Play page's film as the title it was opened from", async () => {
    const heard: Heard[] = [];
    const device = (id: number, name: string): Record<string, unknown> => ({
      id,
      name,
      platform: "web",
      addedAtMs: 0,
      lastUsedAtMs: 0,
      isSignedIn: true,
      isByCode: false,
      isThisDevice: id === 1,
    });
    const live = await drawn(
      <PlayingOn onClose={vi.fn()} />,
      {
        "GET /me/devices": [200, { devices: [device(1, "Laptop"), device(2, "Fire TV")] }],
        "POST /me/casts": [201, { castId: 9, isSender: true, membershipCredential: "sender" }],
      },
      { route: { screen: "play", fileId: 4, itemId: 40, start: resumes }, heard },
    );
    await live.say({ type: "sending" });
    await live.say({ type: "devices", deviceIds: [1, 2], inFrontDeviceIds: [1, 2] });
    await click(buttonWithText(document.body, "Fire TV"));
    expect(heard.find((each) => each.methodAndPath === "POST /me/casts")?.body).toMatchObject({
      toDeviceId: 2,
      fileId: 4,
      itemId: 40,
    });
  });

  it("closes the sheet as the film goes to AirPlay from it (D473)", async () => {
    const started: string[] = [];
    const unoffer = offerAirPlayHere({
      mediaToken: "media",
      grants: sessionAirPlayGrants,
      isPlaying: () => false,
      start: (url) => {
        started.push(url);
      },
      showControls: () => undefined,
    });
    try {
      const grant = { masterPath: "/g/master.m3u8", expiresAtMs: Date.UTC(2026, 10, 14, 12, 0) };
      const { live, onClose } = await opened({ "POST /airplay/grants": [201, grant] });
      await live.say({ type: "sending" });
      await click(buttonWithText(document.body, "AirPlay…"));
      expect(started).toHaveLength(1);
      expect(onClose).toHaveBeenCalledOnce();
    } finally {
      unoffer();
    }
  });

  it("offers no AirPlay while a cast to a device is on, one cast at a time (D523 §7)", async () => {
    const unoffer = offerAirPlayHere({
      mediaToken: "media",
      grants: sessionAirPlayGrants,
      isPlaying: () => false,
      start: () => undefined,
      showControls: () => undefined,
    });
    try {
      const grant = { masterPath: "/g/master.m3u8", expiresAtMs: Date.UTC(2026, 10, 14, 12, 0) };
      const { live } = await opened({ "POST /airplay/grants": [201, grant] });
      await live.say({ type: "sending" });
      expect(document.body.textContent).toContain("AirPlay…");
      await live.say({ type: "sending", sending });
      expect(document.body.textContent).toContain("Fire TV");
      expect(document.body.textContent).not.toContain("AirPlay");
    } finally {
      unoffer();
    }
  });

  /** Playing on, drawn once the live connection says a cast is on, its end answered as given. */
  async function drawnWhileCasting(
    end: Answers[string],
    heard: Heard[],
  ): Promise<ReturnType<typeof vi.fn>> {
    const onClose = vi.fn();
    /** Playing on, drawn once the live connection says a cast is on. */
    function DrawnWhileCasting(): JSX.Element | null {
      return useLive().sending === undefined ? null : <PlayingOn onClose={onClose} />;
    }
    const live = await drawn(
      <DrawnWhileCasting />,
      { "POST /me/casts/9/end": end },
      { route: { screen: "home" }, heard },
    );
    await live.say({ type: "sending", sending });
    return onClose;
  }

  it("says where a cast on plays and not what (the owner, 2026-11-23), the sheet staying open", async () => {
    const onClose = await drawnWhileCasting([200, { positionMs: 0, isPlaying: false }], []);
    expect(onClose).not.toHaveBeenCalled();
    // "only where we're casting to": the device, never the film's name.
    expect(document.querySelector("#cast-on-heading")?.textContent).toBe("Playing on Fire TV");
    expect(document.body.textContent).not.toContain("Metropolis");
  });

  // Principles §28: its Stop hid a failure, the cast going on while the person took it for stopped.
  it("stops casting, tried once more where the first try fails, the sheet staying open", async () => {
    const heard: Heard[] = [];
    const onClose = await drawnWhileCasting(
      [refusal(503, "unavailable"), [200, { positionMs: 0, isPlaying: false }]],
      heard,
    );
    await stopConfirmed();
    expect(heard.filter((each) => each.methodAndPath === "POST /me/casts/9/end")).toHaveLength(2);
    expect([onClose.mock.calls.length, document.querySelector("[role=alert]")]).toEqual([0, null]);
  });

  it("says why Stop casting failed where both tries do, to try again", async () => {
    const onClose = await drawnWhileCasting(
      [refusal(503, "unavailable"), refusal(503, "unavailable")],
      [],
    );
    await stopConfirmed();
    expect(onClose).not.toHaveBeenCalled();
    expect(document.querySelector("[role=alert]")).not.toBeNull();
  });

  it('asks before Stop casting ends the cast, "Stop casting?", naming the screen, focus on Keep casting, which ends nothing (D822)', async () => {
    const heard: Heard[] = [];
    await drawnWhileCasting([200, { positionMs: 0, isPlaying: false }], heard);
    await click(buttonWithText(document.body, "Stop casting"));
    expect(confirm()?.textContent).toContain("Stop casting?");
    expect(confirm()?.textContent).toContain(
      "The film stops playing on Fire TV, and Fire TV disconnects.",
    );
    expect(document.activeElement?.textContent).toBe("Keep casting");
    await click(buttonWithText(confirm() ?? document.body, "Keep casting"));
    expect(confirm()).toBeNull();
    expect(heard.some((each) => each.methodAndPath === "POST /me/casts/9/end")).toBe(false);
  });

  it("confirms Stop casting by a button in the irreversible red, Keep casting plain (D822; the owner, 2026-12-24)", async () => {
    await drawnWhileCasting([200, { positionMs: 0, isPlaying: false }], []);
    await click(buttonWithText(document.body, "Stop casting"));
    const asked = confirm() ?? document.body;
    expect(buttonWithText(asked, "Stop casting")?.className).toBe("irreversible");
    expect(buttonWithText(asked, "Keep casting")?.className).toBe("");
  });

  it("asks before a guest by link's Stop casting lets go of their Chromecast, which only its confirm does (D822)", async () => {
    const stop = vi.fn();
    const cast = {
      isOffered: true,
      castingTo: "Living room",
      isBusy: false,
      problem: undefined,
      start: () => undefined,
      stop,
      airPlayGrants: undefined,
    };
    await drawn(
      <LinkGuestsCastContext value={{ cast, snapshot: undefined }}>
        <PlayingOn onClose={vi.fn()} />
      </LinkGuestsCastContext>,
    );
    await click(buttonWithText(document.body, "Stop casting"));
    expect(confirm()?.textContent).toContain("The film stops playing on Living room");
    expect(stop).not.toHaveBeenCalled();
    await click(buttonWithText(confirm() ?? document.body, "Stop casting"));
    expect(stop).toHaveBeenCalledTimes(1);
  });
});

/** The confirm open now, if any. */
function confirm(): HTMLElement | null {
  return document.querySelector<HTMLElement>('[role="alertdialog"]');
}

/** Stop casting pressed in the sheet, then in its confirm (D822). */
async function stopConfirmed(): Promise<void> {
  await click(buttonWithText(document.body, "Stop casting"));
  await click(buttonWithText(confirm() ?? document.body, "Stop casting"));
}

describe("an old address of the casting page (D384 §2)", () => {
  let mounted: Mounted | undefined;
  afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
  });

  /** /casting, as a history entry holds it, once the live connection says what this device sends. */
  async function leftAt(
    said: Readonly<Record<string, unknown>>,
  ): Promise<ReturnType<typeof servedBy>> {
    const live = fakeTogetherServer();
    const services = servedBy({}, [], "token");
    services.navigation.go({ screen: "casting" });
    mounted = await mount(
      withServices(
        <LiveProvider>
          <CastingLeft />
        </LiveProvider>,
        { ...services, openTogetherSocket: live.openSocket },
      ),
    );
    await live.accept();
    expect(services.navigation.route()).toEqual({ screen: "casting" });
    await live.say(said);
    return services;
  }

  it("goes to the Play page of the film the cast plays, its remote, in its place", async () => {
    const services = await leftAt({ type: "sending", sending });
    expect(services.navigation.route()).toEqual({ screen: "play", fileId: 4, start: resumes });
    expect(services.navigation.behind()).toEqual([{ screen: "browse", library: 1 }]);
  });

  it("goes home where this device casts no film", async () => {
    const services = await leftAt({ type: "sending" });
    expect(services.navigation.route()).toEqual({ screen: "home" });
  });
});
