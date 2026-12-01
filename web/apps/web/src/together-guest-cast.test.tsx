// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import type { JSX } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { buttonWithText, click, mount, servedBy, type Mounted } from "./test-dom.tsx";
import { chromeHints, givenCastSdk, givenHints, grant } from "./test-google-cast.ts";
import { withServices } from "./test-services.tsx";
import { useGuestsCast } from "./together-guest-cast.tsx";
import { keepCastSoundRange } from "./together-sound.ts";

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
  vi.unstubAllGlobals();
  globalThis.localStorage.clear();
});

/** A guest by link's page, as far as its Cast: one button that starts the cast. */
function GuestCasting(): JSX.Element {
  const cast = useGuestsCast(
    { sessionId: 3, credential: "the-guests-membership", locator: "the-memberships-locator" },
    true,
  );
  return (
    <button
      type="button"
      onClick={() => {
        cast.start(false);
      }}
    >
      Cast
    </button>
  );
}

describe("a Watch Together guest by link's cast, from their page (D518)", () => {
  it("hands the Chromecast picked the range the guest chose for one of its name (D598 §3)", async () => {
    givenHints(chromeHints);
    const device = givenCastSdk(vi.stubGlobal);
    keepCastSoundRange("Living room TV", "night");
    const services = {
      ...servedBy({ "POST /together/cast-grants": [201, { grant }] }),
      castReceiverAppId: "ABCD1234",
      throughDiscovery: {
        clientApi: "https://discovery.example/api",
        coreId: "core-1",
        fingerprint: "fp-1",
      },
    };
    mounted = await mount(withServices(<GuestCasting />, services));
    const cast = buttonWithText(mounted.container, "Cast");
    if (cast === undefined) {
      throw new Error("no Cast button");
    }
    await click(cast);
    await vi.waitFor(() => {
      expect(device.sent).toHaveLength(1);
    });
    device.say({ type: "ready", deviceId: 12 });
    expect(device.sent[0]?.[1]).toMatchObject({ type: "guest", grant, soundRange: "night" });
  });
});
