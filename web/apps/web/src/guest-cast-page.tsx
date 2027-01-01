// SPDX-License-Identifier: MPL-2.0

import "./cast-words.ts";

import { useRef, type JSX } from "react";
import { useTranslation } from "react-i18next";

import { CasteeContexts, CasteePanel, CasteeWindow, type CastEnded } from "./cast-page.tsx";
import { useCasteeCommands, useCasteePad } from "./cast-page-hooks.ts";
import { useShowsARemote } from "./hidden-need.ts";
import { VolumeShown } from "./over-the-picture.tsx";
import { useHasControlsOverThePicture } from "./upright.ts";
import { StatusNote } from "./status-note.tsx";
import { useShowsACasteesVolume, useVolumeShown } from "./volume-shown.ts";
import { useGuestsCastTarget, type GuestsCast } from "./guest-cast-page-hooks.ts";
import { guestsUpward, PlayWayBackFilmContext } from "./play-upward.ts";
import { useGroupsWayBackFilm } from "./play-group-film-hooks.ts";
import { GuestsWayOut } from "./together-guest-held.tsx";

/**
 * A Watch Together guest's page while their device casts the group's film (D797 §1): the cast page
 * every cast draws (cast-page.tsx), the castee's picture of its place where the video would be,
 * upright the talking face and offers over it and the timeline, the pad and the menus under it, else
 * the player's overlay over it, End cast in full screen's place where the cast is the tray's. Its target
 * is the group's film as the guest's session commands it, its sound and its choices those the guest's
 * device says in that session (useGuestsCastTarget). Its way back asks before the guest leaves
 * (GuestsWayOut, D800); Talk and the pill are the remote's own, no bar being drawn on a Play page
 * (D913 §2).
 */
export function GuestsCastPage(
  props: GuestsCast & {
    readonly castingTo: string;
    /**
     * A guest by link's page, which keeps their own top bar, with Cast and Stop casting, and their
     * panel (D518): the cast page stands in the page under them, not over the whole window.
     */
    readonly isInPage: boolean;
    /** The cast its End cast ends (D803); none for a guest by link's, whose top bar stops it. */
    readonly ending: CastEnded | undefined;
  },
): JSX.Element {
  const { t } = useTranslation();
  // Its page hidden, it keeps connecting as when shown, so the group's controls stay at hand (D482 §3).
  useShowsARemote();
  const { target, problem } = useGuestsCastTarget(props);
  const fileId = props.snapshot?.group?.fileId ?? 0;
  const stageRef = useCasteeCommands(target);
  const volume = useVolumeShown();
  useShowsACasteesVolume(target.sound, volume.show);
  const pad = useCasteePad(target, undefined, volume.show);
  const isOver = useHasControlsOverThePicture();
  const playRef = useRef<HTMLDivElement>(null);
  const isDisabled = !target.isReady;
  // The way back names the film as the session names it, poster and lines, as the guest's player's
  // does (P9): a guest by link reads no title by its id (D762, D787 §9).
  const film = useGroupsWayBackFilm(props.snapshot?.group);
  const stage = {
    stageRef,
    fileId,
    target,
    art: undefined,
    centre: <VolumeShown sound={target.sound} isShown={volume.isShown} />,
  };
  return (
    <section
      className={props.isInPage ? "castee-play castee-play--in-page" : "castee-play"}
      aria-label={t("cast.on", { name: props.castingTo })}
    >
      {/* The guest's way out, the remote's ‹ asking before they leave, no bar being drawn on a Play
          page (D913 §2). */}
      <CasteeContexts fileId={fileId} itemId={undefined} upward={guestsUpward}>
        <PlayWayBackFilmContext value={film}>
          <GuestsWayOut>
            {isOver ? (
              <CasteeWindow
                stage={stage}
                target={target}
                moves={{}}
                start={{ isDisabled, pad: { playRef } }}
                ending={props.ending}
              />
            ) : (
              <CasteePanel
                stage={stage}
                target={target}
                isDisabled={isDisabled}
                pad={{ ...pad, playRef, isSoundDisabled: false }}
                ending={props.ending}
              />
            )}
          </GuestsWayOut>
        </PlayWayBackFilmContext>
      </CasteeContexts>
      {problem === undefined ? null : <StatusNote told={{ kind: "problem", text: problem }} />}
    </section>
  );
}
