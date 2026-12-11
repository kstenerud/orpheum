// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import type { JSX } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { currentNotice } from "./notice.ts";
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

/**
 * A guest by link's page, as far as its Cast: one button that starts the cast, the device it casts
 * to, and why it failed.
 */
function GuestCasting(): JSX.Element {
  const cast = useGuestsCast(
    { sessionId: 3, credential: "the-guests-membership", locator: "the-memberships-locator" },
    true,
  );
  return (
    <>
      <button
        type="button"
        onClick={() => {
          cast.start(false);
        }}
      >
        Cast
      </button>
      <p className="casting-to">{cast.castingTo}</p>
      <p className="problem">{cast.problem}</p>
    </>
  );
}

/** The guest's page served a grant through the discovery, as a guest by link's is. */
const guestServices = {
  ...servedBy({ "POST /together/cast-grants": [201, { grant }] }),
  castReceiverAppId: "ABCD1234",
  throughDiscovery: {
    clientApi: "https://discovery.example/api",
    coreId: "core-1",
    fingerprint: "fp-1",
  },
};

/** The guest's page mounted, Cast pressed, and the device picked handed its grant. */
async function castHanded(device: { readonly sent: readonly unknown[] }): Promise<Mounted> {
  const page = await mount(withServices(<GuestCasting />, guestServices));
  const cast = buttonWithText(page.container, "Cast");
  if (cast === undefined) {
    throw new Error("no Cast button");
  }
  await click(cast);
  await vi.waitFor(() => {
    expect(device.sent).toHaveLength(1);
  });
  return page;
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

/**
 * D675 §9–10's words for a cast stopped for a version: the first on the page says to cast again, the
 * next that the versions differ. The page counts them, so either may be a test's.
 */
const versionStopWords = [
  "Casting stopped. Cast again.",
  "This page and the server are different versions, and one of them needs updating.",
];

describe("a Watch Together guest's cast to a receiver the core refuses for its version (D675 §9)", () => {
  it("says the version stop's words as the receiver fails for its version before it is ready", async () => {
    givenHints(chromeHints);
    const device = givenCastSdk(vi.stubGlobal);
    mounted = await castHanded(device);
    device.say({ type: "failed", reason: "r", code: "versionMismatch" });
    await vi.waitFor(() => {
      expect(versionStopWords).toContain(mounted?.container.querySelector(".problem")?.textContent);
    });
  });

  it("tells the guest of it as the receiver, ready, says the core refused it for its version", async () => {
    givenHints(chromeHints);
    const device = givenCastSdk(vi.stubGlobal);
    const noted = vi.spyOn(console, "debug").mockImplementation(() => undefined);
    mounted = await castHanded(device);
    device.say({ type: "ready", deviceId: 12 });
    await vi.waitFor(() => {
      expect(mounted?.container.querySelector(".casting-to")?.textContent).not.toBe("");
    });
    device.say({ type: "failed", reason: "r", code: "versionMismatch" });
    await vi.waitFor(() => {
      expect(versionStopWords).toContain(currentNotice()?.text);
    });
    expect(noted.mock.calls.map((call) => call.join(" "))).toContain(
      "Orpheum: the Cast receiver said the core refused it for its version: casting stopped",
    );
  });
});
