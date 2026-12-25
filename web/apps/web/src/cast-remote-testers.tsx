// SPDX-License-Identifier: MPL-2.0

import "./play-words.ts";
import "./cast-words.ts";

import type { PlaybackReport } from "@orpheum/sdk/together";
import { useState, type JSX } from "react";
import { useTranslation } from "react-i18next";

import { audioTrackLabel } from "./audio-tracks.tsx";
import { HowItPlays } from "./how-it-plays.tsx";
import { ListOption } from "./list-box.tsx";
import { DialogClose, ModalDialog } from "./modal-dialog.tsx";

/**
 * ⚙'s For testers on the cast's remote (D851 §1), the player's own (player-menus.tsx) over the device
 * cast to: its entry for the menu, above Report a problem (D754 §7), and its dialog, drawn outside
 * the menu. The dialog reads the television's playback report as it stands (D371 §4): how it plays,
 * original or converted, at what quality, over what link, and the sound track and subtitles it plays.
 * Read-only; no frame timing, which the receiver does not report yet. No entry until the receiver
 * says how it plays.
 */
export function useTestersFromTheRemote(playback: PlaybackReport | undefined): {
  readonly entry: JSX.Element | null;
  readonly dialog: JSX.Element | null;
} {
  const { t } = useTranslation();
  const [isOpen, setIsOpen] = useState(false);
  if (playback === undefined) {
    return { entry: null, dialog: null };
  }
  const closed = (): void => {
    setIsOpen(false);
  };
  return {
    entry: (
      <ListOption
        onChoose={() => {
          setIsOpen(true);
        }}
      >
        {t("play.forTesters.open")}
      </ListOption>
    ),
    dialog: isOpen ? (
      <ModalDialog
        label={t("play.forTesters.heading")}
        onClose={closed}
        footer={<DialogClose onClose={closed} />}
      >
        <TelevisionPlays playback={playback} />
      </ModalDialog>
    ) : null,
  };
}

/** The television's playback as its report says it: how it plays, then its sound track and subtitles. */
function TelevisionPlays(props: { readonly playback: PlaybackReport }): JSX.Element {
  const { t } = useTranslation();
  const { playback } = props;
  const track = useSoundTrackPlayed(playback);
  const subtitles = subtitlesShown(playback);
  return (
    <>
      <p>{t("cast.testers.device")}</p>
      <HowItPlays playback={playback} />
      {track === undefined ? null : <p>{t("cast.testers.soundTrack", { track })}</p>}
      {subtitles === undefined ? null : (
        <p>
          {t("cast.testers.subtitles", {
            track: subtitles === "" ? t("play.subtitles.off") : subtitles,
          })}
        </p>
      )}
    </>
  );
}

/** The sound track the television plays, named as 💬 names it; undefined where it does not say. */
function useSoundTrackPlayed(playback: PlaybackReport): string | undefined {
  const { t, i18n } = useTranslation();
  const { sound } = playback;
  const track = sound?.audioTracks.find((each) => each.streamId === sound.audioStreamId);
  if (track === undefined) {
    return undefined;
  }
  return audioTrackLabel(track, i18n.language, {
    unknownLanguage: t("play.audio.unknownLanguage"),
    commentary: t("play.audio.commentary"),
    described: t("play.audio.described"),
  });
}

/** The subtitles the television shows by their label, "" for none; undefined where it does not say. */
function subtitlesShown(playback: PlaybackReport): string | undefined {
  const { picture } = playback;
  if (picture === undefined) {
    return undefined;
  }
  const key = picture.subtitleKey;
  return key === undefined
    ? ""
    : (picture.subtitles.find((each) => each.key === key)?.label ?? key);
}
