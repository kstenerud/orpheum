// SPDX-License-Identifier: MPL-2.0

import { useSessionVoice } from "./session-voice.ts";
import "./together-on-the-remote.css";
import "./cast-words.ts";

import type { CastSending } from "@orpheum/sdk/live-connection";
import type { PlayerSoundRange } from "@orpheum/sdk/playback-sound";
import type { TogetherConnection } from "@orpheum/sdk/together-connection";
import type {
  CarriesPictureChoices,
  CarriesSoundChoices,
} from "@orpheum/sdk/together-connection-abilities";
import type { TogetherSnapshot } from "@orpheum/sdk/together-connection-snapshot";
import { useState, type JSX } from "react";
import { useTranslation } from "react-i18next";

import { tabStorage } from "./browser-storage.ts";
import { ReceiverSubtitles } from "./cast-remote-choices.tsx";
import { useRangeKeeping } from "./cast-remote-keep.ts";
import { ownCasteePictureIn, ownCasteeSoundRangeIn } from "./castee-target.ts";
import { Stack } from "./layout.tsx";
import { MoreMenuOf } from "./over-video-menu.tsx";
import { problemText } from "./problem.ts";
import { SessionRemote } from "./session-remote.tsx";
import { SoundRangeEntries, SoundSubmenu } from "./sound-menu.tsx";
import { useMembership } from "./together-membership.ts";
import { keepCastSoundRange } from "./together-sound.ts";
import { TogetherNews } from "./together-news.tsx";
import { TogetherButton, TogetherPanel } from "./together-over-the-film.tsx";
import { SessionTalk, VoiceControls } from "./together-voice.tsx";
import { RemoteVolumeRow } from "./volume-row.tsx";
import { useCastSent } from "./session-store.ts";

/** Leaves the dialog's opening and closing to the dialog: nothing over the remote waits on it. */
function noOverlay(): void {
  // The cast's remote has no overlay to hold shown, as the film's has.
}

/**
 * Watch Together on a guest's page while it casts the group's film, the phone showing no film
 * (D440 §5): as over the film (§2, §3, §6), the slider row, each other person's in the session; Talk
 * beside it; and Watch Together's one button, the session's panel moved into the dialog it opens,
 * the guest's Leave; then what lies behind the remote (TogetherBehindTheRemote). The cast's own
 * remote draws the overlay's 🔈, Talk and Watch Together's sign instead (D444), and the part behind.
 */
export function TogetherOnTheRemote(): JSX.Element {
  const voice = useSessionVoice();
  return (
    <Stack space="2" align="start">
      <RemoteVolumeRow voice={voice} />
      <div className="together-on-the-remote__buttons">
        <SessionTalk isOverVideo={false} />
        <TogetherButton isOverVideo={false} onOpenChange={noOverlay} />
      </div>
      <TogetherBehindTheRemote />
    </Stack>
  );
}

/** The guest's session as their cast's remote works it: the group's controls, and the device's sound and subtitles. */
type GuestsRemote = TogetherConnection & CarriesSoundChoices & CarriesPictureChoices;

/** Keeps a range chosen for the device a guest casts to, before the device hears it (D598 §3). */
type KeepsRange = (range: PlayerSoundRange) => Promise<void>;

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
  guestCast: { readonly castingTo: string | undefined; readonly stop: () => void } | undefined,
): {
  readonly isCasting: boolean;
  readonly stage:
    | { readonly castingTo: string; readonly keepRange: KeepsRange; readonly onStop?: () => void }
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
      keepCastSoundRange(castingTo, range);
      return Promise.resolve();
    };
    return { isCasting, stage: { castingTo, keepRange, onStop: guests.stop } };
  }
  return { isCasting, stage: { castingTo, keepRange: trayKeepsRange(keepFor, sending) } };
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
 * A guest's stage while their device casts the group's film (play-group.tsx's ViewingArea): the
 * device it plays on, the cast's controls, Watch Together's among them, the phone the control centre
 * (D440 §5), and, where onStop is given, Stop casting: a guest by link's, whose cast is not the
 * tray's (D518). Its 💬 and 🎧 are the device's subtitles and its dynamic range, each where it says them.
 */
export function CastingStage(props: {
  readonly snapshot: TogetherSnapshot | undefined;
  readonly connection: GuestsRemote | undefined;
  readonly castingTo: string;
  readonly keepRange: KeepsRange;
  readonly onStop?: (() => void) | undefined;
}): JSX.Element {
  const { t } = useTranslation();
  return (
    <section className="together-viewer__viewing" aria-label={t("together.stage")}>
      <p>{t("cast.playingOn", { name: props.castingTo })}</p>
      {props.onStop === undefined ? null : (
        <button type="button" onClick={props.onStop}>
          {t("cast.stop")}
        </button>
      )}
      <SessionRemote snapshot={props.snapshot} connection={props.connection} durationMs={0} />
      <CastingSubtitles snapshot={props.snapshot} connection={props.connection} />
      <CastingSound {...props} />
      <TogetherOnTheRemote />
    </section>
  );
}

/**
 * 💬 Subtitles on a guest's cast's remote (playback-assembled-once.md §4 B4), the cast remote's own
 * menu (ReceiverSubtitles): the tracks the device playing in the guest's part offers, the one it
 * shows and their timing, shown where it says them. A choice goes through the session, which relays
 * it to the guest's other devices, the device showing it; nothing is kept, as a guest keeps no
 * choice (D469 §4), and no subtitles are found, a guest being refused the person's routes.
 */
function CastingSubtitles(props: {
  readonly snapshot: TogetherSnapshot | undefined;
  readonly connection: GuestsRemote | undefined;
}): JSX.Element | null {
  const picture = ownCasteePictureIn(props.snapshot);
  if (picture === undefined || props.connection === undefined) {
    return null;
  }
  return <ReceiverSubtitles picture={picture} connection={props.connection} onFind={undefined} />;
}

/**
 * ⚙ › Sound on a guest's cast's remote (R61), its Dynamic range alone (D598 §3), the cast remote's words
 * and rows (cast-remote-choices.tsx's ReceiverSoundRange): shown where the device taking the guest's
 * part says the range it plays at. A range chosen is kept for the device (keepRange), then sent it
 * through the session, which relays it to the guest's other devices: the device asks for the group's
 * film again at it, from where the group is, the group told nothing. A keeping that fails sends
 * nothing and says why under the ranges.
 */
function CastingSound(props: {
  readonly snapshot: TogetherSnapshot | undefined;
  readonly connection: GuestsRemote | undefined;
  readonly keepRange: KeepsRange;
}): JSX.Element | null {
  const { t } = useTranslation();
  const [problem, setProblem] = useState<string | undefined>(undefined);
  const { connection, keepRange } = props;
  const current = ownCasteeSoundRangeIn(props.snapshot);
  if (current === undefined || connection === undefined) {
    return null;
  }
  const choose = (range: PlayerSoundRange): void => {
    keepRange(range).then(
      () => {
        setProblem(undefined);
        connection.chooseSound({ kind: "soundRange", range });
      },
      (cause: unknown) => {
        setProblem(problemText(t, cause));
      },
    );
  };
  return (
    <MoreMenuOf onOpenChange={noOverlay}>
      <SoundSubmenu isBoostOn={undefined} range={current}>
        <SoundRangeEntries state={{ current, choose, problem }} />
      </SoundSubmenu>
    </MoreMenuOf>
  );
}

/**
 * What of Watch Together lies behind a remote: the voices' tap, where they wait for one, on the
 * page, and, for a host, the session's panel. The voice is the page's, the host's tab-wide
 * (SessionVoiceProvider) or the guest's page's (play-group.tsx), so it plays on as the page turns
 * from the player to the remote and back: nothing here holds it. The host's player, whose panel
 * Watch Together's button moves into its dialog (the host's people, grants and End), is not drawn
 * while casting, so the host's panel is drawn here (hostedSnapshot, the session this tab hosts as
 * the remote reads it), on the page unseen; the guest's page draws its own, and hides it on its page
 * while casting. With no session, the button's dialog starts one from the remote.
 */
export function TogetherBehindTheRemote(props: {
  readonly hostedSnapshot?: TogetherSnapshot | undefined;
}): JSX.Element {
  const { t } = useTranslation();
  const voice = useSessionVoice();
  // The host's session voice is the tab's (SessionVoiceProvider), the one this page holds.
  const isHosting = useMembership(tabStorage, "host") !== undefined;
  return (
    <>
      {voice !== undefined && voice.snapshot.isHearing && voice.tap.isWaiting ? (
        <button type="button" className="together-voice__tap" onClick={voice.tap.play}>
          {t("together.voice.tapToHear")}
        </button>
      ) : null}
      {!isHosting || voice === undefined ? null : (
        <TogetherPanel isHomeHidden>
          <TogetherNews snapshot={props.hostedSnapshot} />
          <VoiceControls {...voice} tap={{ ...voice.tap, isWaiting: false }} />
        </TogetherPanel>
      )}
    </>
  );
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
