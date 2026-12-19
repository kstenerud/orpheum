// SPDX-License-Identifier: MPL-2.0

import "./session-sheet.css";
import "./now-playing-words.ts";

import { useEffect, useId, useRef, type JSX } from "react";
import { useTranslation } from "react-i18next";

import { PlayingOn } from "./cast-dialog.tsx";
import { focusWithTheBrowsersRing } from "./focus-navigation.ts";
import type { CastFilm } from "./cast.ts";
import { DialogClose, ModalDialog } from "./modal-dialog.tsx";
import type { SessionSheetSection } from "./session-panel-open.ts";
import { WatchingWith, useTogetherInvite } from "./together-dialog.tsx";
import { InviteDialogs } from "./together-invite.tsx";

/**
 * The session sheet (D752 §4): one sheet for where the film plays and who watches with this person,
 * from the screen's right edge on a computer and its bottom on a phone, opened by the bar's chips at
 * their section, whose heading takes the focus; closing it leaves the page as it was. Playing on is
 * the screens to play on, or the cast a receiver has taken with Stop casting (cast-dialog.tsx);
 * Watching with is Watch Together's (together-dialog.tsx). Invite stands in the sheet's place until
 * it is done (together-invite.tsx).
 */
export function SessionSheet(props: {
  readonly section: SessionSheetSection;
  readonly film?: CastFilm | undefined;
  readonly onClose: () => void;
}): JSX.Element {
  const { t } = useTranslation();
  const playingOnId = useId();
  const watchingWithId = useId();
  const playingOnRef = useRef<HTMLHeadingElement>(null);
  const watchingWithRef = useRef<HTMLHeadingElement>(null);
  // The sheet opens at Watching with's section, never straight onto the invite as Watch Together's
  // dialog did with nothing on: Invite is one of the section's buttons.
  const inviteShown = useTogetherInvite(true);
  const { section } = props;
  useEffect(() => {
    const heading = section === "playingOn" ? playingOnRef.current : watchingWithRef.current;
    if (heading !== null) {
      focusWithTheBrowsersRing(heading);
    }
  }, [section, inviteShown.isShown]);
  if (inviteShown.isShown) {
    return <InviteDialogs onMaking={inviteShown.show} onClose={props.onClose} />;
  }
  return (
    <ModalDialog
      label={t("nowPlaying.sheet.label")}
      isSheet
      onClose={props.onClose}
      footer={<DialogClose onClose={props.onClose} />}
    >
      <section className="session-sheet__section" aria-labelledby={playingOnId}>
        <h2 id={playingOnId} ref={playingOnRef} tabIndex={-1}>
          {t("nowPlaying.sheet.playingOn")}
        </h2>
        <PlayingOn film={props.film} onClose={props.onClose} />
      </section>
      <section className="session-sheet__section" aria-labelledby={watchingWithId}>
        <h2 id={watchingWithId} ref={watchingWithRef} tabIndex={-1}>
          {t("nowPlaying.sheet.watchingWith")}
        </h2>
        <WatchingWith onClose={props.onClose} onInvite={inviteShown.show} />
      </section>
    </ModalDialog>
  );
}
