// SPDX-License-Identifier: MPL-2.0

import type { TogetherConnection } from "@orpheum/sdk/together-connection";
import { readyForSoundAtTap } from "@orpheum/sdk/together-sound";
import type { BrowserVoiceDevices } from "@orpheum/sdk-web";
import { useCallback, useEffect, useMemo, useState } from "react";

import { useServices } from "./services.ts";

// A Watch Together guest's page and its tap, which lets the film and the voices play with sound:
// the one video the session's films play in, the voice devices the same tap readies, whether the page
// has been pressed, and the server told when the page asks for a tap (together-viewer-tap.tsx).

/** The one video every film of the session plays in, and whether the page has had a tap yet. */
export interface KeptVideo {
  readonly video: HTMLVideoElement;
  readonly hasHadATap: boolean;
  /** From a tap the page's listener may not hear as a click, as the Join's submitting: the same. */
  readonly tapped: () => void;
}

/**
 * The video every film of the session plays in, which each tap anywhere on the page, made before its
 * film or between films, the Join's among them, lets play with sound (readyForSoundAtTap), as the
 * same tap readies the voices (playWaitingAtTaps): one tap gives a guest both, whichever starts first
 * (the owner, 2026-10-13). A video made per film needed a tap of its own on an iPhone.
 */
export function useKeptVideo(hasHadATapAlready = false): KeptVideo {
  const [video] = useState(() => document.createElement("video"));
  const [hasHadATap, setHasHadATap] = useState(hasHadATapAlready);
  const tapped = useCallback(() => {
    readyForSoundAtTap(video);
    setHasHadATap(true);
  }, [video]);
  useEffect(() => {
    document.addEventListener("click", tapped, true);
    return () => {
      document.removeEventListener("click", tapped, true);
    };
  }, [tapped]);
  return { video, hasHadATap, tapped };
}

/**
 * Whether the page has had a press since it loaded (the browser's sticky activation), which lets a
 * film play with sound: a page reached by one, as a signed-in guest's Play page from the tray's
 * dialog, asks for no tap to continue.
 */
export function hasBeenPressed(): boolean {
  const activation: unknown = Reflect.get(navigator, "userActivation");
  return (
    typeof activation === "object" &&
    activation !== null &&
    Reflect.get(activation, "hasBeenActive") === true
  );
}

/**
 * The guest's voice devices, the page's from its opening to its closing, so the Join's tap readies
 * them as it does the kept video, and they last from one membership to the next.
 */
export function useViewerVoiceDevices(): BrowserVoiceDevices {
  const { voiceDevices } = useServices();
  const devices = useMemo(() => voiceDevices(), [voiceDevices]);
  useEffect(
    () => () => {
      devices.close();
    },
    [devices],
  );
  return devices;
}

/**
 * Tells the server, once connected, that the page asks for a tap to continue: how the browser came
 * to show it, how long since it loaded, and whether it joined itself. An iPhone that joined by its
 * keyboard's Go was asked straight after, and nothing said whether its page had loaded again (the
 * owner's test, 2026-10-13).
 */
export function useToldContinueAsked(
  connection: Pick<TogetherConnection, "note"> | undefined,
  hasJoinedHere: boolean,
): void {
  useEffect(() => {
    if (connection === undefined) {
      return;
    }
    const entry = performance.getEntriesByType("navigation").at(0);
    const type = entry !== undefined && "type" in entry ? entry.type : "navigate";
    connection.note({
      kind: "continueAsked",
      why: isNavigationType(type) ? type : "navigate",
      page: `loadedMsAgo=${String(Math.round(performance.now()))} joinedHere=${String(hasJoinedHere)}`,
    });
  }, [connection, hasJoinedHere]);
}

const navigationTypes = ["navigate", "reload", "back_forward", "prerender"] as const;

/** Whether type is a way a browser shows a page that the server knows. */
function isNavigationType(type: unknown): type is (typeof navigationTypes)[number] {
  return navigationTypes.some((known) => known === type);
}
