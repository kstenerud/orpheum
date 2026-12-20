// SPDX-License-Identifier: MPL-2.0

import { offeredRungsOf, playerOfferedRungsEvent } from "@orpheum/player";
import { useEffect, useEffectEvent, useSyncExternalStore, type RefObject } from "react";

import { deviceDataCaps, type DataCaps } from "./data-cap.ts";

/**
 * What the player's quality choices (QualityChoices, data-cap-choices.tsx) follow: the rungs the
 * film's ladder offers, this device's cap on the network it is on, and the cap falling under a file.
 */

/**
 * The rungs of the film the video in videoRef plays on its ladder (offeredRungsOf), drawn again as
 * its player tells them; undefined while it plays no ladder, its own file.
 */
export function useOfferedRungs(
  videoRef: RefObject<HTMLVideoElement | null>,
): readonly number[] | undefined {
  return useSyncExternalStore(
    (told) => {
      const video = videoRef.current;
      video?.addEventListener(playerOfferedRungsEvent, told);
      return () => {
        video?.removeEventListener(playerOfferedRungsEvent, told);
      };
    },
    () => {
      const video = videoRef.current;
      return video === null ? undefined : offeredRungsOf(video);
    },
  );
}

/**
 * The cap now, the network it is for, and whether the person said that network is limited, drawn
 * again at each choice and change of network.
 */
export function useCapNow(caps: DataCaps): {
  readonly kind: string;
  readonly capKbps: number | undefined;
  readonly isMarkedLimited: boolean;
} {
  const now = useSyncExternalStore(
    (listener) => caps.subscribe(listener),
    () => `${caps.kind()} ${String(caps.isMarkedLimited())} ${String(caps.capKbps() ?? "")}`,
  );
  const [kind = "unknown", marked = "", kept = ""] = now.split(" ");
  return {
    kind,
    capKbps: kept === "" ? undefined : Number(kept),
    isMarkedLimited: marked === "true",
  };
}

/**
 * Calls onFall, where given, when this device's cap falls under fileKbps where it was not: a film
 * playing its own file of that rate then asks for its ladder from where it stands, which a cap
 * plays it on (D489, D491).
 */
export function useWhenTheCapFallsUnder(fileKbps: number, onFall: (() => void) | undefined): void {
  const fell = useEffectEvent(() => {
    onFall?.();
  });
  useEffect(
    () =>
      deviceDataCaps().whenCapFallsUnder(fileKbps, () => {
        fell();
      }),
    [fileKbps],
  );
}
