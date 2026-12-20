// SPDX-License-Identifier: MPL-2.0

import "./session-sheet.css";
import "./now-playing-words.ts";

import { useId, type JSX } from "react";
import { useTranslation } from "react-i18next";

import { PlayingOn } from "./cast-dialog.tsx";
import type { CastFilm } from "./cast.ts";
import { DialogClose, ModalDialog } from "./modal-dialog.tsx";
import type { SessionSheetSection } from "./session-panel-open.ts";
import { useFocusesTheSection } from "./session-sheet-focus.ts";
import { WatchingWith, useTogetherInvite } from "./together-dialog.tsx";
import { InviteInline } from "./together-invite.tsx";

/**
 * The session sheet (D752 §4): one sheet for where the film plays and who watches with this person,
 * from the screen's right edge on a computer and its bottom on a phone, opened by the bar's chips at
 * their section, whose heading takes the focus; closing it leaves the page as it was. Playing on is
 * the screens to play on, or the cast a receiver has taken with Stop casting (cast-dialog.tsx);
 * Watching with is Watch Together's (together-dialog.tsx). Invite is drawn in Watching with's place,
 * the sheet staying open, until Cancel or Done brings Watching with back (together-invite.tsx).
 */
export function SessionSheet(props: {
  readonly section: SessionSheetSection;
  readonly film?: CastFilm | undefined;
  readonly onClose: () => void;
}): JSX.Element {
  const { t } = useTranslation();
  const playingOnId = useId();
  const watchingWithId = useId();
  // The sheet opens at Watching with's section, never straight onto the invite as Watch Together's
  // dialog did with nothing on: Invite is one of the section's buttons.
  const inviteShown = useTogetherInvite(true);
  const { playingOnRef, watchingWithRef } = useFocusesTheSection(
    props.section,
    inviteShown.isShown,
  );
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
        {inviteShown.isShown ? (
          <InviteInline onMaking={inviteShown.show} onDone={inviteShown.hide} />
        ) : (
          // Who watches, not what: the bar holds the film and Playing on the cast (R20, R23).
          <WatchingWith
            onClose={props.onClose}
            onInvite={inviteShown.show}
            showsWhatPlays={false}
          />
        )}
      </section>
    </ModalDialog>
  );
}
