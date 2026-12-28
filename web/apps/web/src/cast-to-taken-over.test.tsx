// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { afterEach, describe, expect, it } from "vitest";

import { CastTargets } from "./cast-to.tsx";
import { LiveProvider } from "./live.tsx";
import { startAt } from "./router.ts";
import {
  buttonWithText,
  click,
  mount,
  refusal,
  servedBy,
  type Heard,
  type Mounted,
} from "./test-dom.tsx";
import { withServices } from "./test-services.tsx";
import { liveAndSession } from "./test-together.ts";

/** A device of the person's, as GET /me/devices lists it. */
function device(id: number, name: string, isThisDevice = false): Record<string, unknown> {
  return {
    id,
    name,
    platform: "web",
    addedAtMs: 0,
    lastUsedAtMs: Date.UTC(2026, 11, 28, 20, 0),
    isSignedIn: true,
    isByCode: false,
    isThisDevice,
  };
}

/** The film playing here as Cast's menu was opened: film 4, at 61 s. */
const playingHere = (): { fileId: number; start: ReturnType<typeof startAt> } => ({
  fileId: 4,
  start: startAt(61_000),
});

describe("a cast started from an own session another device takes over meanwhile (D875 §17)", () => {
  let mounted: Mounted | undefined;
  afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
  });

  it("names the own session the film stands in, and says nothing where another device took it over as the cast started (D875 §17)", async () => {
    const heard: Heard[] = [];
    const services = servedBy(
      {
        "GET /me/devices": [200, { devices: [device(1, "Laptop", true), device(2, "Fire TV")] }],
        "POST /me/casts": refusal(409, "stale"),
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
    await sockets.live.say({
      type: "ownSession",
      ownSession: { sessionId: 31, membershipCredential: "own-credential" },
    });
    await sockets.live.say({ type: "devices", deviceIds: [1, 2], inFrontDeviceIds: [1, 2] });
    await click(buttonWithText(mounted.container, "Fire TV"));
    expect(heard.find((each) => each.methodAndPath === "POST /me/casts")?.body).toEqual({
      toDeviceId: 2,
      fileId: 4,
      positionMs: 61_000,
      fromSessionId: 31,
    });
    expect(mounted.container.querySelector("[role=alert]")).toBeNull();
    expect(mounted.container.textContent).not.toContain("Asking Fire TV");
  });
});
