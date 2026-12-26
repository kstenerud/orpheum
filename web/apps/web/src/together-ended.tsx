// SPDX-License-Identifier: MPL-2.0

import type { JSX } from "react";
import { useTranslation } from "react-i18next";

import { clockText } from "./date-time-text.ts";
import { arrivalMark } from "./focus-navigation.ts";
import { Cluster, Stack } from "./layout.tsx";
import { ModalDialog } from "./modal-dialog.tsx";
import { PersonChip } from "./person-chip.tsx";
import { chipLetter } from "./person-letter.ts";
import { PlayIcon } from "./player-icons.tsx";
import { startAt } from "./router.ts";
import { useServices } from "./services.ts";
import { StatusNote } from "./status-note.tsx";
import { useTitleReadIfAny } from "./title-read.ts";
import type { EndedSession } from "./together-ended-session.ts";
import type { TakeBack } from "./together-joining.ts";

/**
 * The pop-up that tells a guest their session ended: their host ending it (board 38), the host's chip
 * and name and how far the group watched its film; else, where no host is known (ended undefined),
 * why, in the words told. A guest signed in here may keep watching the film on their own from there,
 * played as their own (WhoseFilm), the membership forgotten already; a guest by link alone has no
 * library to play it from, and has one button (the playback batch's plan, §1): Close, or, where
 * onOk is given, OK, which does it (D778 §4: where every dead end goes). A guest whose place moved
 * to another device by its link has Take back beside it, where takeBack is given (D867 §12).
 */
export function SessionEndedDialog(props: {
  readonly ended: EndedSession | undefined;
  /** What the pop-up says where no host is known (ended undefined): why the session is over. */
  readonly told?: string | undefined;
  /** Whether the guest is signed in here, with a library to play the film from and read its title by. */
  readonly isSignedIn: boolean;
  readonly onClose: () => void;
  /** Where given, the one button is OK, which does this in place of closing (D778 §4). */
  readonly onOk?: (() => void) | undefined;
  /** Take back, for a place moved to another device by its link (D867 §12). */
  readonly takeBack?: TakeBack | undefined;
}): JSX.Element {
  const { t } = useTranslation();
  const { navigation } = useServices();
  const { ended, onClose, onOk, takeBack } = props;
  const heading = useEndedHeading(ended, props.told);
  const film = ended?.film;
  const keepWatching =
    film !== undefined && props.isSignedIn ? (
      <button
        type="button"
        {...arrivalMark}
        onClick={() => {
          onClose();
          navigation.replace({
            screen: "play",
            fileId: film.fileId,
            start: startAt(film.positionMs),
          });
        }}
      >
        <Cluster space="2">
          <PlayIcon />
          {t("together.ended.keepWatching")}
        </Cluster>
      </button>
    ) : null;
  return (
    <ModalDialog
      role="alertdialog"
      label={heading}
      onClose={onClose}
      footer={
        <>
          <button
            type="button"
            {...(keepWatching === null ? arrivalMark : {})}
            onClick={onOk ?? onClose}
          >
            {onOk === undefined ? t("together.ended.close") : t("together.ended.ok")}
          </button>
          {keepWatching}
          <TakeBackButton takeBack={takeBack} />
        </>
      }
    >
      <Stack space="3">
        <EndedHeading ended={ended} heading={heading} />
        {film === undefined ? null : <WatchedUpTo film={film} isSignedIn={props.isSignedIn} />}
        <TakeBackProblem takeBack={takeBack} />
      </Stack>
    </ModalDialog>
  );
}

/** Take back's button, where it is offered (D867 §12), pressed once until its request is answered. */
function TakeBackButton(props: { readonly takeBack: TakeBack | undefined }): JSX.Element | null {
  const { t } = useTranslation();
  const { takeBack } = props;
  if (takeBack === undefined) {
    return null;
  }
  return (
    <button type="button" disabled={takeBack.isBusy} onClick={takeBack.take}>
      {t("together.ended.takeBack")}
    </button>
  );
}

/** Why Take back failed, where it did. */
function TakeBackProblem(props: { readonly takeBack: TakeBack | undefined }): JSX.Element | null {
  const problem = props.takeBack?.problem;
  return problem === undefined ? null : <StatusNote told={{ kind: "problem", text: problem }} />;
}

/** What the pop-up is headed: who ended the session, else, no host known, why it is over (told). */
function useEndedHeading(ended: EndedSession | undefined, told: string | undefined): string {
  const { t } = useTranslation();
  return ended === undefined ? (told ?? "") : t("together.ended.heading", { host: ended.hostName });
}

/** The pop-up's heading, after the chip of the host who ended the session where one is known. */
function EndedHeading(props: {
  readonly ended: EndedSession | undefined;
  readonly heading: string;
}): JSX.Element {
  const { ended } = props;
  return (
    <Cluster space="3">
      {ended === undefined ? null : (
        <PersonChip letters={chipLetter(ended.hostName)} joinOrder={ended.hostJoinOrder} />
      )}
      <h2>{props.heading}</h2>
    </Cluster>
  );
}

/**
 * "You watched ‹film› together up to 33:45.": the film by its title where it can be read, signed in
 * (a guest by link alone has no account to read it by), else "the film".
 */
function WatchedUpTo(props: {
  readonly film: NonNullable<EndedSession["film"]>;
  readonly isSignedIn: boolean;
}): JSX.Element {
  const { t, i18n } = useTranslation();
  const { film } = props;
  const title = useTitleReadIfAny(props.isSignedIn ? film.itemId : undefined);
  const name =
    title.state === "loaded" && title.value !== undefined
      ? title.value.name
      : t("together.ended.theFilm");
  return (
    <p>
      {t("together.ended.watchedUpTo", {
        film: name,
        position: clockText(film.positionMs, i18n.language),
      })}
    </p>
  );
}
