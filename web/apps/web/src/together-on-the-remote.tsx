// SPDX-License-Identifier: MPL-2.0

import { useSessionVoice } from "./session-voice.ts";
import "./cast-words.ts";

import type { CastSending } from "@orpheum/sdk/live-connection";
import type { TogetherSnapshot } from "@orpheum/sdk/together-connection-snapshot";
import type { JSX } from "react";
import { useTranslation } from "react-i18next";

import { useRangeKeeping } from "./cast-remote-keep.ts";
import { GuestsCastPage, type GuestsRemote, type KeepsRange } from "./guest-cast-page.tsx";
import { Stack } from "./layout.tsx";
import { keepCastSoundRangeMode } from "./together-sound.ts";
import { SessionTalk } from "./together-voice.tsx";
import { RemoteVolumeRow } from "./volume-row.tsx";
import { useCastSent } from "./session-store.ts";

/**
 * Watch Together on a guest's page while it casts the group's film, the phone showing no film
 * (D440 §5): as over the film (§2, §3), the slider row, the Voices ↔ Film slider (D768 §5), and Talk
 * under it; then what lies behind the remote (TogetherBehindTheRemote). The rest of the session, the
 * guest's Leave among it, is the session sheet's Watching with, which the bar's chip opens (D752 §4).
 * The cast's own remote draws the overlay's 🔊 and Talk instead (D444), and the part behind.
 */
export function TogetherOnTheRemote(): JSX.Element {
  const voice = useSessionVoice();
  return (
    <Stack space="2" align="start">
      <RemoteVolumeRow voice={voice} />
      <SessionTalk isOverVideo={false} />
      <TogetherBehindTheRemote />
    </Stack>
  );
}

/** A range a device signed in as the person keeps itself, as its own press would (D469). */
const keptByTheDevice: KeepsRange = () => Promise.resolve();

/**
 * Whether this page casts the group's film (useIsCastingTheGroupsFilm), by the tray's cast or a guest
 * by link's (guestCast, D518), and, where it is known where to, the stage it shows (CastingStage),
 * with where a range chosen for the device is kept (D598 §3): a guest by link's in their browser by
 * the Chromecast's name; a signed-in guest's Chromecast's by them and its name, kept by its id as
 * the cast's remote keeps it (D602 §1, cast-remote-keep.ts); a device signed in as the person keeps
 * its own.
 */
export function useCastingTheGroupsFilm(
  snapshot: TogetherSnapshot | undefined,
  guestCast: { readonly castingTo: string | undefined } | undefined,
): {
  readonly isCasting: boolean;
  readonly stage:
    | {
        readonly castingTo: string;
        readonly keepRange: KeepsRange;
        /** A guest by link's: the page keeps their own top bar and panel (GuestsCastPage). */
        readonly isInPage: boolean;
      }
    | undefined;
} {
  const keepFor = useRangeKeeping();
  const sending = useCastSent();
  const guests = guestCast?.castingTo === undefined ? undefined : guestCast;
  const isCasting = useIsCastingTheGroupsFilm(snapshot, guests !== undefined);
  const castingTo = guests?.castingTo ?? sending?.receiverName;
  if (!isCasting || castingTo === undefined) {
    return { isCasting, stage: undefined };
  }
  if (guests !== undefined) {
    const keepRange: KeepsRange = (range) => {
      keepCastSoundRangeMode(castingTo, range);
      return Promise.resolve();
    };
    return { isCasting, stage: { castingTo, keepRange, isInPage: true } };
  }
  const keepRange = trayKeepsRange(keepFor, sending);
  return { isCasting, stage: { castingTo, keepRange, isInPage: false } };
}

/**
 * Where the tray's cast keeps a range chosen for its device: a guest receiver's by its id, as the
 * cast's remote keeps it (D602 §1); a device signed in as the person keeps its own.
 */
function trayKeepsRange(
  keepFor: ReturnType<typeof useRangeKeeping>,
  sending: CastSending | undefined,
): KeepsRange {
  if (sending?.isGuestReceiver !== true) {
    return keptByTheDevice;
  }
  const receiverDeviceId = sending.receiverDeviceId;
  return (range) => keepFor(receiverDeviceId, range);
}

/**
 * A guest's stage while their device casts the group's film (play-group.tsx's ViewingArea): the cast
 * page every cast draws (GuestsCastPage, D797 §1), the phone the control centre (D440 §5), and what
 * lies behind the remote. A guest by link's Stop casting is their top bar's, by Cast (D518).
 */
export function CastingStage(props: {
  readonly snapshot: TogetherSnapshot | undefined;
  readonly connection: GuestsRemote | undefined;
  readonly castingTo: string;
  readonly keepRange: KeepsRange;
  readonly isInPage: boolean;
}): JSX.Element {
  return (
    <>
      <GuestsCastPage {...props} />
      <TogetherBehindTheRemote />
    </>
  );
}

/**
 * What of Watch Together lies behind a remote: the voices' tap, where they wait for one, on the
 * page. The voice is the page's, the host's tab-wide (SessionVoiceProvider) or the guest's page's
 * (play-group.tsx), so it plays on as the page turns from the player to the remote and back: nothing
 * here holds it.
 */
export function TogetherBehindTheRemote(): JSX.Element | null {
  const { t } = useTranslation();
  const voice = useSessionVoice();
  return voice !== undefined && voice.snapshot.isHearing && voice.tap.isWaiting ? (
    <button type="button" className="together-voice__tap" onClick={voice.tap.play}>
      {t("together.voice.tapToHear")}
    </button>
  ) : null;
}

/**
 * Whether this device casts while its session plays a film: the device it casts to plays the film
 * in its place (play-group.tsx's ViewingArea), and the page is the cast's controls. A guest by
 * link casts with no cast made (isTheGuestsPartCast): a Chromecast takes their part (D518).
 */
export function useIsCastingTheGroupsFilm(
  snapshot: TogetherSnapshot | undefined,
  isTheGuestsPartCast = false,
): boolean {
  const sending = useCastSent();
  const isCasting = isTheGuestsPartCast || sending?.isAccepted === true;
  return isCasting && (snapshot?.group?.fileId ?? 0) !== 0;
}
