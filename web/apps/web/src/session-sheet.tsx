// SPDX-License-Identifier: MPL-2.0

import "./session-sheet.css";
import "./now-playing-words.ts";

import { use, useId, useState, type JSX } from "react";
import { useTranslation } from "react-i18next";

import { PlayingOn } from "./cast-dialog.tsx";
import type { CastFilm } from "./cast.ts";
import { DialogClose, ModalDialog } from "./modal-dialog.tsx";
import { useMyPlaying, type DevicePlaying } from "./my-playing.ts";
import type { SessionSheetOpen, SessionSheetSection } from "./session-panel-open.ts";
import { PlayingList, TakenOverDialog, TakeOverDialog } from "./session-playing.tsx";
import { useFocusesTheSection } from "./session-sheet-focus.ts";
import { InviteInline } from "./together-invite.tsx";
import { useInviteShown } from "./together-inviting.ts";
import { WatchingWith } from "./together-watching-with.tsx";
import { MeContext } from "./signed-in-me.ts";

/**
 * The session sheet (D752 §4): one sheet for what the person's devices play, where the film plays and
 * who watches with this person, from the screen's right edge on a computer and its bottom on a phone,
 * opened by the bar's chips at their section, whose heading takes the focus; closing it leaves the
 * page as it was. Playing lists, for a person signed in, each of their devices with a film open, any
 * other one's press opening its facts and Take over in the sheet's place (D872 §1, §2); opened on a
 * device whose film another took over, the sheet is the dialog saying so (D872 §5). Playing on is
 * the screens to play on, or the cast a receiver has taken with Stop casting (cast-dialog.tsx);
 * Watching with is Watch Together's one place (together-watching-with.tsx). Invite is drawn in
 * Watching with's place, the sheet staying open, until Cancel or Done brings Watching with back
 * (together-invite.tsx).
 */
export function SessionSheet(props: {
  readonly section: SessionSheetSection;
  readonly film?: CastFilm | undefined;
  readonly takenOver?: SessionSheetOpen["takenOver"];
  readonly onClose: () => void;
}): JSX.Element {
  const isSignedIn = use(MeContext) !== undefined;
  const [pickedDeviceId, setPickedDeviceId] = useState<number | undefined>(undefined);
  const sheet = <Sheet {...props} isSignedIn={isSignedIn} onPick={setPickedDeviceId} />;
  if (isSignedIn && (props.takenOver !== undefined || pickedDeviceId !== undefined)) {
    return (
      <PlayingDialog
        takenOver={props.takenOver}
        pickedDeviceId={pickedDeviceId}
        onBack={() => {
          setPickedDeviceId(undefined);
        }}
        onClose={props.onClose}
        sheet={sheet}
      />
    );
  }
  return sheet;
}

/**
 * The dialog in the sheet's place: the taken-over one (D872 §5), or the facts of the device picked
 * under Playing (D872 §2), the sheet itself where that device has closed its film.
 */
function PlayingDialog(props: {
  readonly takenOver: SessionSheetOpen["takenOver"];
  readonly pickedDeviceId: number | undefined;
  readonly onBack: () => void;
  readonly onClose: () => void;
  readonly sheet: JSX.Element;
}): JSX.Element {
  const [playing] = useMyPlaying();
  const listed: readonly DevicePlaying[] = playing.state === "loaded" ? playing.value : [];
  const { takenOver } = props;
  if (takenOver !== undefined) {
    const taken = listed.find(
      (each) => each.sessionId === takenOver.sessionId && !each.isThisDevice,
    );
    return (
      <TakenOverDialog deviceName={takenOver.deviceName} taken={taken} onClose={props.onClose} />
    );
  }
  const picked = listed.find((each) => each.deviceId === props.pickedDeviceId);
  if (picked === undefined) {
    return props.sheet;
  }
  return <TakeOverDialog playing={picked} onBack={props.onBack} onClose={props.onClose} />;
}

function Sheet(props: {
  readonly section: SessionSheetSection;
  readonly film?: CastFilm | undefined;
  readonly isSignedIn: boolean;
  readonly onPick: (deviceId: number) => void;
  readonly onClose: () => void;
}): JSX.Element {
  const { t } = useTranslation();
  const playingOnId = useId();
  const watchingWithId = useId();
  // The sheet opens at Watching with's section, never straight onto the invite: Invite is one of the
  // section's buttons.
  const inviteShown = useInviteShown();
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
      {props.isSignedIn ? <PlayingSection onPick={props.onPick} /> : null}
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
          <WatchingWith onClose={props.onClose} onInvite={inviteShown.show} />
        )}
      </section>
    </ModalDialog>
  );
}

/** Playing (D872 §1): the person's devices with a film open; none drawn where none has one. */
function PlayingSection(props: {
  readonly onPick: (deviceId: number) => void;
}): JSX.Element | null {
  const { t } = useTranslation();
  const playingId = useId();
  const [playing] = useMyPlaying();
  if (playing.state !== "loaded" || playing.value.length === 0) {
    return null;
  }
  return (
    <section className="session-sheet__section" aria-labelledby={playingId}>
      <h2 id={playingId}>{t("nowPlaying.sheet.playing")}</h2>
      <PlayingList playing={playing.value} onPick={props.onPick} />
    </section>
  );
}
