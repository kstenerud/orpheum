// SPDX-License-Identifier: MPL-2.0

import { offeredRungsOf, playerOfferedRungsEvent, type OfferedRung } from "@orpheum/player";
import { useEffect, useEffectEvent, useSyncExternalStore, type RefObject } from "react";

import { deviceDataCaps, type DataCaps } from "./data-cap.ts";
import type { VideoElement } from "@orpheum/sdk/media-element";

/**
 * What the player's quality choices (Data saver, data-cap-choices.tsx) follow: the rungs the
 * film's ladder offers, the device's limits on the network it is on (D769, D850 §1), and the cap
 * falling under a file.
 */

/**
 * The rungs of the film the video in videoRef plays on its ladder (offeredRungsOf), drawn again as
 * its player tells them; undefined while it plays no ladder, its own file.
 */
export function useOfferedRungs(
  videoRef: RefObject<VideoElement | null>,
): readonly OfferedRung[] | undefined {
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

/** What ⚙'s Data saver draws of the person's limits now (useCapNow). */
export interface CapNow {
  /** The cap a film plays under now, kbit/s; undefined for none. */
  readonly capKbps: number | undefined;
  /** This device's quality for limited networks, kbit/s; undefined for no limit. */
  readonly limitedNetworkCapKbps: number | undefined;
  /** Whether the network the device is on is limited (DataCaps.isLimited). */
  readonly isLimited: boolean;
  /** Whether the core remembers the person's word that it is (DataCaps.isRemembered). */
  readonly isRemembered: boolean;
}

/**
 * The cap now, this device's quality for limited networks, and whether the network is limited and
 * remembered so, drawn again at each choice, change of network and read of the core.
 */
export function useCapNow(caps: DataCaps): CapNow {
  const now = useSyncExternalStore(
    (listener) => caps.subscribe(listener),
    () =>
      [caps.capKbps(), caps.limitedNetworkCapKbps(), caps.isLimited(), caps.isRemembered()]
        .map((part) => String(part ?? ""))
        .join(" "),
  );
  const [cap = "", limited = "", isLimited = "", isRemembered = ""] = now.split(" ");
  return {
    capKbps: cap === "" ? undefined : Number(cap),
    limitedNetworkCapKbps: limited === "" ? undefined : Number(limited),
    isLimited: isLimited === "true",
    isRemembered: isRemembered === "true",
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
