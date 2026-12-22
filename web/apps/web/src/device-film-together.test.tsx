// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

/**
 * Watch Together and the bar's film, for privacy (D787 §6): a host starting with nothing playing
 * removes it, one starting while a film plays keeps it, and a film removed never comes back.
 */

import "./i18n.ts";

import { act, type JSX } from "react";
import { afterEach, describe, expect, it } from "vitest";

import { tabStorage } from "./browser-storage.ts";
import { putDeviceFilm, readDeviceFilm } from "./device-film.ts";
import { useNotesPlaybackHere } from "./playing-here.ts";
import { SessionSheet } from "./session-sheet.tsx";
import {
  buttonWithText,
  click,
  enter,
  mount,
  servedBy,
  submit,
  type Mounted,
} from "./test-dom.tsx";
import { withServices } from "./test-services.tsx";
import { theSheetsDevices } from "./test-together.ts";
import { forgetMembership } from "./together-storage.ts";

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
  window.sessionStorage.clear();
  window.localStorage.clear();
});

/** A Play page of this tab playing its own film by playback 7, where isPlaying; else none. */
function PlayingHere(props: { readonly isPlaying: boolean }): null {
  useNotesPlaybackHere(props.isPlaying ? 7 : undefined);
  return null;
}

/** Starts session 3 by the session sheet's invite, a film playing in this tab where isPlaying. */
async function startASession(isPlaying: boolean): Promise<void> {
  const karl = { id: 1, name: "Karl", isHost: true };
  const details = { sessionId: 3, links: [], members: [karl] };
  const services = servedBy(
    {
      ...theSheetsDevices,
      "POST /together": [
        200,
        { sessionId: 3, membershipCredential: "host-credential", isNew: true, details },
      ],
      "GET /together/3": [200, details],
      "POST /together/3/links": [201, { linkId: 4, secret: "defghjkmnpqrstvwxyz0123456789" }],
    },
    [],
    "token",
  );
  const sheet: JSX.Element = (
    <>
      <PlayingHere isPlaying={isPlaying} />
      <SessionSheet section="watchingWith" onClose={() => undefined} />
    </>
  );
  mounted = await mount(withServices(sheet, services));
  await click(buttonWithText(document.body, "Invite someone"));
  await enter(document.querySelector(".watch-together__invite input"), "Grandma");
  await submit(document.querySelector(".watch-together__invite form"));
  expect(window.sessionStorage.getItem("orpheum.together.host")).toContain("host-credential");
}

describe("a host starting a session and the bar's film (D787 §6)", () => {
  it("removes the bar's film where the host starts with nothing playing, and it does not come back as the session ends", async () => {
    putDeviceFilm({ fileId: 3, itemId: 10, playCountAtStart: 1 });
    await startASession(false);
    expect(readDeviceFilm()).toBeUndefined();
    act(() => {
      forgetMembership(tabStorage(), "host");
    });
    expect(readDeviceFilm()).toBeUndefined();
  });

  it("keeps the bar's film where the host starts while a film plays here, and after the session", async () => {
    putDeviceFilm({ fileId: 3, itemId: 10, playCountAtStart: 1 });
    await startASession(true);
    expect(readDeviceFilm()).toEqual({ fileId: 3, itemId: 10, playCountAtStart: 1 });
    act(() => {
      forgetMembership(tabStorage(), "host");
    });
    expect(readDeviceFilm()?.fileId).toBe(3);
  });
});
