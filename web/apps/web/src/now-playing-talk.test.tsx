// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import type { VoiceSnapshot } from "@orpheum/sdk/together-voice";
import type { TogetherVoice } from "@orpheum/sdk/together-voice";
import { afterEach, describe, expect, it } from "vitest";

import { tabStorage } from "./browser-storage.ts";
import { LiveProvider } from "./live.tsx";
import type { NavigationForm } from "./navigation-places.ts";
import { NowPlayingPlace } from "./now-playing.tsx";
import { SessionVoiceContext } from "./session-voice.ts";
import { filmReads, welcome } from "./test-castee.tsx";
import { mount, servedBy, settleUntil, type Mounted } from "./test-dom.tsx";
import { withServices } from "./test-services.tsx";
import { liveAndSession } from "./test-together.ts";
import { keepMembership } from "./together-storage.ts";
import type { VoiceInUse } from "./use-voice.ts";

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
  window.sessionStorage.clear();
  Reflect.deleteProperty(navigator, "mediaDevices");
});

/** The voice of the session this tab hosts, off. */
const voice: VoiceInUse = {
  credential: "host-credential",
  voice: {} as unknown as TogetherVoice,
  snapshot: { status: "off", partners: [], partnerGains: {} } as unknown as VoiceSnapshot,
  tap: { isWaiting: false, play: () => undefined },
};

/**
 * Talk on the bar of session 7, hosted by this tab on a device with a microphone, its group playing
 * group, the bar in form.
 */
async function hostedBar(
  group: typeof welcome.group,
  form: NavigationForm = "rail",
): Promise<HTMLElement | null> {
  Object.defineProperty(navigator, "mediaDevices", {
    configurable: true,
    value: { enumerateDevices: () => Promise.resolve([{ kind: "audioinput" }]) },
  });
  keepMembership(tabStorage(), "host", { sessionId: 7, credential: "host-credential" });
  const sockets = liveAndSession();
  const services = servedBy(
    {
      "GET /me/casts": [200, { casts: [] }],
      "GET /me/devices": [200, { devices: [] }],
      "GET /together/7": [200, { sessionId: 7, links: [], members: [], fileId: 0 }],
      "GET /files/4/up-next": [200, {}],
      ...filmReads,
    },
    [],
    "token",
  );
  mounted = await mount(
    withServices(
      <LiveProvider>
        <SessionVoiceContext value={voice}>
          <NowPlayingPlace form={form} hasLastPlayed={false} />
        </SessionVoiceContext>
      </LiveProvider>,
      { ...services, openTogetherSocket: sockets.openSocket },
    ),
  );
  await sockets.live.accept();
  await sockets.live.say({ type: "devices", deviceIds: [1, 2] });
  await sockets.session.accept();
  await sockets.session.say({ ...welcome, sessionId: 7, group });
  const talk = (): HTMLElement | null =>
    mounted?.container.querySelector<HTMLElement>(".now-playing .together-voice__talk--bare") ??
    null;
  await settleUntil(() => talk() !== null);
  return talk();
}

// The owner, 2026-12-20: hosting a session with nothing on yet, the bar had no microphone; "the
// microphone button should be present the whole session, not just when playing something".
describe("Talk on the now-playing bar", () => {
  it("shows the whole session, before its first film too, beside the idle bar's pill", async () => {
    const talk = await hostedBar({ ...welcome.group, fileId: 0 });
    expect(talk).not.toBeNull();
    expect(talk?.closest(".now-playing")?.classList.contains("now-playing--idle")).toBe(true);
  });

  // D777 §3: a television's bar is the computer's, Talk on it where the television has a microphone.
  it.each([
    ["before its first film", 0],
    ["while its film plays", welcome.group.fileId],
  ])(
    "shows on a television's bar, %s, where the television has a microphone (D777 §3)",
    async (_, fileId) => {
      const talk = await hostedBar({ ...welcome.group, fileId }, "television");
      expect(talk?.closest(".now-playing")?.classList.contains("now-playing--television")).toBe(
        true,
      );
    },
  );
});
