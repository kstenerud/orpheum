// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

/**
 * Take back bringing back the cast the session's move away ended on this device (D867 §14,
 * together-cast-back.ts): an AirPlay one offered again in one press. A Google Cast one is cast again
 * by Take back's own press, through Chrome's picker, which only a device shows (VQ585).
 */

import "./i18n.ts";
import { act, type JSX } from "react";
import { afterEach, expect, it } from "vitest";

import { sessionAirPlayGrants } from "./airplay.ts";
import { offerAirPlayHere, type AirPlayHere } from "./airplay-here.ts";
import { resumes } from "./router.ts";
import { noteHostedElsewhere } from "./session-store.ts";
import { SessionSheet } from "./session-sheet.tsx";
import { forgetCastTakenFrom, keepCastTakenFrom, takeBackCast } from "./together-cast-back.ts";
import {
  buttonWithText,
  click,
  mount,
  servedBy,
  settleAnswers,
  settleUntil,
  type Heard,
  type Mounted,
} from "./test-dom.tsx";
import { withServices } from "./test-services.tsx";
import { theSheetsDevices } from "./test-together.ts";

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
  window.sessionStorage.clear();
  window.localStorage.clear();
});

/** A film this tab offers AirPlay for, faked: it notes each start's address. */
function fakeHere(isPlaying: boolean): AirPlayHere & { readonly did: string[] } {
  const did: string[] = [];
  return {
    did,
    mediaToken: "media",
    grants: sessionAirPlayGrants,
    isPlaying: () => isPlaying,
    start: (url) => {
      did.push(`start ${url}`);
    },
    showControls: () => undefined,
  };
}

/** AirPlay offered here, playing on AirPlay or not. */
function offer(here: AirPlayHere): void {
  act(() => {
    unoffer?.();
    unoffer = offerAirPlayHere(here);
  });
}

function TheSheet(): JSX.Element {
  return <SessionSheet section="watchingWith" onClose={() => undefined} />;
}

/** The sheet open over film 9's Play page on the device session 3 moved away from, and its requests. */
async function openTakenFrom(): Promise<Heard[]> {
  const heard: Heard[] = [];
  const services = servedBy(
    {
      ...theSheetsDevices,
      "POST /together/3/host-here": [200, { sessionId: 3, membershipCredential: "taken-back" }],
      "GET /together/3": [
        200,
        { sessionId: 3, links: [], members: [{ id: 1, name: "Karl", isHost: true, devices: [] }] },
      ],
      "POST /airplay/grants": [
        201,
        { masterPath: grantPath, expiresAtMs: Date.UTC(2026, 11, 26, 12, 0) },
      ],
    },
    heard,
    "token",
  );
  services.navigation.go({ screen: "play", fileId: 9, start: resumes });
  noteHostedElsewhere({ sessionId: 3, deviceName: "the Mac", isTakenFrom: true });
  mounted = await mount(withServices(<TheSheet />, services));
  await settleUntil(() => buttonWithText(document.body, "Take back") !== undefined);
  return heard;
}

function castAgain(): HTMLElement | undefined {
  return buttonWithText(document.body, "Cast to AirPlay again");
}

it("offers after Take back, in one press, the AirPlay cast the move away ended (D867 §14)", async () => {
  offer(fakeHere(true));
  keepCastTakenFrom(3);
  const here = fakeHere(false);
  offer(here);
  const heard = await openTakenFrom();
  expect(castAgain()).toBeUndefined();
  await click(buttonWithText(document.body, "Take back"));
  expect(heard.map((each) => each.methodAndPath)).toContain("POST /together/3/host-here");
  await settleUntil(() => castAgain()?.hasAttribute("disabled") === false);
  await click(castAgain());
  expect(here.did).toEqual([`start ${new URL(grantPath, globalThis.location.origin).href}`]);
  expect(castAgain()).toBeUndefined();
});

it("offers no AirPlay again where AirPlay plays on still, the move having left it on", async () => {
  offer(fakeHere(true));
  keepCastTakenFrom(3);
  await openTakenFrom();
  await click(buttonWithText(document.body, "Take back"));
  expect(castAgain()).toBeUndefined();
  offer(fakeHere(false));
  await settleAnswers();
  expect(castAgain()).toBeUndefined();
});

it("keeps nothing to bring back where the move ended no cast here, and only for the session it took", () => {
  keepCastTakenFrom(3);
  expect(takeBackCast(3)).toBeUndefined();
  offer(fakeHere(true));
  keepCastTakenFrom(3);
  expect(takeBackCast(4)).toBeUndefined();
});
