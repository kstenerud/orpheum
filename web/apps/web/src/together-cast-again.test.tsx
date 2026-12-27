// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

/**
 * A move here offering again the cast the server says the device it moved from made, which the move
 * ended (D871 §8, together-cast-back.ts's offerCastAgain): one press that opens the browser's own
 * picker, where this browser makes that kind of cast, and none else. Which receiver Chrome's picker
 * then casts to only a device shows (VQ589).
 */

import "./i18n.ts";
import { act, type JSX } from "react";
import { afterEach, expect, it, vi } from "vitest";

import { sessionAirPlayGrants } from "./airplay.ts";
import { offerAirPlayHere, type AirPlayHere } from "./airplay-here.ts";
import { resumes } from "./router.ts";
import { noteHostedElsewhere } from "./session-store.ts";
import { SessionSheet } from "./session-sheet.tsx";
import { forgetCastTakenFrom, keepCastTakenFrom, offerCastAgain } from "./together-cast-back.ts";
import { buttonWithText, click, mount, servedBy, settleUntil, type Mounted } from "./test-dom.tsx";
import { chromeHints, givenCastSdk, givenHints, grant } from "./test-google-cast.ts";
import { withServices } from "./test-services.tsx";
import { theSheetsDevices } from "./test-together.ts";
import type { Services } from "./services.ts";

const grantPath = "/api/v1/bytes/media/g/grant/master.m3u8";

let mounted: Mounted | undefined;
let unoffer: (() => void) | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
  unoffer?.();
  unoffer = undefined;
  forgetCastTakenFrom();
  noteHostedElsewhere(undefined);
  vi.unstubAllGlobals();
  givenHints(undefined);
  window.sessionStorage.clear();
  window.localStorage.clear();
});

/** A film this tab offers AirPlay for, not playing on it, faked: it notes each start's address. */
function offerAirPlay(): AirPlayHere & { readonly did: string[] } {
  const did: string[] = [];
  const here = {
    did,
    mediaToken: "media",
    grants: sessionAirPlayGrants,
    isPlaying: () => false,
    start: (url: string) => {
      did.push(`start ${url}`);
    },
    showControls: () => undefined,
  };
  act(() => {
    unoffer = offerAirPlayHere(here);
  });
  return here;
}

function TheSheet(): JSX.Element {
  return <SessionSheet section="watchingWith" onClose={() => undefined} />;
}

/**
 * The sheet open over film 9's Play page on a device session 3 moved away from, its Take back
 * answered with castAgain, the cast the device it went to said it made; more: more of the page's
 * services, as a Google Cast one's. Its session has a locator, as a signed-in page's does.
 */
async function openTakenFrom(castAgain: unknown, more: Partial<Services> = {}): Promise<void> {
  const services = servedBy(
    {
      ...theSheetsDevices,
      "POST /together/3/host-here": [
        200,
        { sessionId: 3, membershipCredential: "taken-back", castAgain },
      ],
      "GET /together/3": [
        200,
        { sessionId: 3, links: [], members: [{ id: 1, name: "Karl", isHost: true, devices: [] }] },
      ],
      "POST /airplay/grants": [
        201,
        { masterPath: grantPath, expiresAtMs: Date.UTC(2026, 11, 26, 12, 0) },
      ],
    },
    [],
    "token",
  );
  services.navigation.go({ screen: "play", fileId: 9, start: resumes });
  noteHostedElsewhere({ sessionId: 3, deviceName: "the Mac", isTakenFrom: true });
  const session = { ...services.session, locator: () => "locator-1" };
  mounted = await mount(withServices(<TheSheet />, { ...services, session, ...more }));
  await settleUntil(() => buttonWithText(document.body, "Take back") !== undefined);
  await click(buttonWithText(document.body, "Take back"));
}

/** Google Cast as Chrome offers it, through a discovery, its grants answered. */
const googleCast: Partial<Services> = {
  castReceiverAppId: "ABCD1234",
  askGuestCastGrant: () => Promise.resolve(grant),
  throughDiscovery: {
    clientApi: "https://discovery.example/api",
    coreId: "core-1",
    fingerprint: "fp-1",
  },
};

it("offers, in one press, the AirPlay cast the device the session moved from made (D871 §8)", async () => {
  const here = offerAirPlay();
  await openTakenFrom({ kind: "airPlay" });
  const again = (): HTMLElement | undefined =>
    buttonWithText(document.body, "Cast to AirPlay again");
  await settleUntil(() => again()?.hasAttribute("disabled") === false);
  await click(again());
  expect(here.did).toEqual([`start ${new URL(grantPath, globalThis.location.origin).href}`]);
  expect(again()).toBeUndefined();
});

it("offers, in one press that opens Chrome's picker, the Google Cast the device moved from made", async () => {
  givenHints(chromeHints);
  const device = givenCastSdk(vi.stubGlobal);
  await openTakenFrom({ kind: "googleCast", receiverName: "the TV" }, googleCast);
  const again = (): HTMLElement | undefined =>
    buttonWithText(document.body, "Cast to the TV again");
  await settleUntil(() => again() !== undefined);
  await click(again());
  await settleUntil(() => device.requests() === 1);
  expect(device.requests()).toBe(1);
});

it("offers no Google Cast again where this browser makes none, nor AirPlay where this tab offers none", async () => {
  await openTakenFrom({ kind: "googleCast", receiverName: "the TV" }, googleCast);
  await act(async () => {
    await Promise.resolve();
  });
  expect(buttonWithText(document.body, "Cast to the TV again")).toBeUndefined();
  act(() => {
    forgetCastTakenFrom();
    offerCastAgain(3, { kind: "airPlay" });
  });
  expect(buttonWithText(document.body, "Cast to AirPlay again")).toBeUndefined();
});

it("offers nothing again where this device's own Take back casts again the cast it kept", async () => {
  givenHints(chromeHints);
  givenCastSdk(vi.stubGlobal);
  act(() => {
    unoffer = offerAirPlayHere({ ...offerAirPlayStub(), isPlaying: () => true });
  });
  keepCastTakenFrom(3);
  offerAirPlay();
  await openTakenFrom({ kind: "googleCast", receiverName: "the TV" }, googleCast);
  await settleUntil(() => buttonWithText(document.body, "Cast to AirPlay again") !== undefined);
  expect(buttonWithText(document.body, "Cast to the TV again")).toBeUndefined();
});

function offerAirPlayStub(): AirPlayHere {
  return {
    mediaToken: "media",
    grants: sessionAirPlayGrants,
    isPlaying: () => false,
    start: () => undefined,
    showControls: () => undefined,
  };
}
