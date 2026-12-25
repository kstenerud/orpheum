// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import type { JSX } from "react";
import { act } from "react";
import { afterEach, describe, expect, it } from "vitest";

import {
  chromecastSendingNow,
  startChromecastConnecting,
  type ConnectingTold,
} from "./google-cast-connecting.ts";
import { LiveProvider } from "./live.tsx";
import { PlayOrSendOn } from "./play-or-send-on.tsx";
import type { PlayedHereFrom } from "./play-opened.ts";
import { useNotesPlayingHere } from "./playing-here.ts";
import { startAt, startPositionMsOf } from "./router.ts";
import {
  click,
  buttonWithText,
  mount,
  servedBy,
  settleUntil,
  type Heard,
  type Mounted,
} from "./test-dom.tsx";
import { withServices } from "./test-services.tsx";
import { liveAndSession } from "./test-together.ts";

/** The cast the Chromecast's connect made, its receiver ready with no film yet. */
const madeWithNoFilm = {
  castId: 9,
  receiverDeviceId: 2,
  receiverName: "Living room TV",
  fileId: 0,
  itemName: "",
  durationMs: 0,
  isAccepted: true,
};

/** The film played here, which stands at 95 s once played. */
const standsAt95s = { positionMs: () => 95_000, isPaused: () => false };

function PlayedHere(props: { readonly from: PlayedHereFrom }): JSX.Element {
  useNotesPlayingHere(8, standsAt95s);
  return <p>{`playing here from ${String(startPositionMsOf(props.from.start))}`}</p>;
}

const sentOn = (heard: Heard[]): unknown =>
  heard.find((each) => each.methodAndPath === "POST /me/casts/9/play")?.body;

describe("a Play page and a Chromecast's cast made with no film (D854)", () => {
  let mounted: Mounted | undefined;
  let connect: ConnectingTold | undefined;
  afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
    connect?.end();
    connect = undefined;
    chromecastSendingNow(undefined, false);
  });

  /**
   * The Play page's film 8 from 30 s, the device sending what sending says, a Chromecast connecting
   * where isConnecting.
   */
  async function opened(
    heard: Heard[],
    how: { readonly isConnecting: boolean; readonly sending?: typeof madeWithNoFilm },
  ): Promise<ReturnType<typeof liveAndSession>> {
    if (how.isConnecting) {
      connect = startChromecastConnecting("Living room TV", () => undefined);
    }
    const sockets = liveAndSession();
    const services = servedBy(
      {
        "POST /me/casts/9/play": [200, { castId: 9, isSender: true }],
        "GET /me/casts": [200, { casts: [] }],
      },
      heard,
      "token",
    );
    mounted = await mount(
      withServices(
        <LiveProvider>
          <PlayOrSendOn
            fileId={8}
            start={startAt(30_000)}
            shouldPlayHere={how.sending !== undefined}
            playHere={(from) => <PlayedHere from={from} />}
          />
        </LiveProvider>,
        { ...services, openTogetherSocket: sockets.openSocket },
      ),
    );
    await sockets.live.accept();
    await sockets.live.say(
      how.sending === undefined ? { type: "sending" } : { type: "sending", sending: how.sending },
    );
    return sockets;
  }

  // A beta tester, 2026-12-25: a Chromecast picked on another page, Play pressed while it connected
  // played the film in the browser, the cast then made with nothing on it (§1).
  it("says the Chromecast is connecting and plays nothing here, then sends the film there from the page's start as the cast is made (§1)", async () => {
    const heard: Heard[] = [];
    const sockets = await opened(heard, { isConnecting: true });
    expect(mounted?.container.textContent).toContain("Connecting to Living room TV");
    expect(mounted?.container.textContent).not.toContain("playing here");
    connect?.made(9);
    await sockets.live.say({ type: "sending", sending: madeWithNoFilm });
    act(() => {
      chromecastSendingNow(9, true);
    });
    await settleUntil(() => sentOn(heard) !== undefined);
    expect(sentOn(heard)).toEqual({ fileId: 8, positionMs: 30_000 });
    expect(mounted?.container.textContent).not.toContain("playing here");
  });

  it("plays the film here from the page's start at the connect's Cancel (§1)", async () => {
    const heard: Heard[] = [];
    await opened(heard, { isConnecting: true });
    const cancel = buttonWithText(mounted?.container ?? document.body, "Cancel");
    if (cancel === undefined) {
      throw new Error("no Cancel");
    }
    await click(cancel);
    await settleUntil(() => mounted?.container.textContent.includes("playing here") === true);
    expect(mounted?.container.textContent).toContain("playing here from 30000");
    expect(heard).toEqual([]);
  });

  it("sends the film playing here to a cast made later with no film, from where it stands here (§2)", async () => {
    const heard: Heard[] = [];
    const sockets = await opened(heard, { isConnecting: false });
    expect(mounted?.container.textContent).toContain("playing here from 30000");
    await sockets.live.say({ type: "sending", sending: madeWithNoFilm });
    await settleUntil(() => sentOn(heard) !== undefined);
    expect(sentOn(heard)).toEqual({ fileId: 8, positionMs: 95_000 });
  });

  it("leaves alone a cast with no film the page was played here over on purpose (§2)", async () => {
    const heard: Heard[] = [];
    await opened(heard, { isConnecting: false, sending: madeWithNoFilm });
    expect(mounted?.container.textContent).toContain("playing here from 30000");
    expect(heard).toEqual([]);
  });
});
