// SPDX-License-Identifier: MPL-2.0

import type { JSX } from "react";
import { useTranslation } from "react-i18next";

import { clockText } from "./date-time-text.ts";
import { arrivalMark } from "./focus-navigation.ts";
import { Cluster, Stack } from "./layout.tsx";
import { ModalDialog } from "./modal-dialog.tsx";
import { lettersOf, PersonChip } from "./person-chip.tsx";
import { PlayIcon } from "./player-icons.tsx";
import { startAt } from "./router.ts";
import { useServices } from "./services.ts";
import { useTitleReadIfAny } from "./title-read.ts";
import type { EndedSession } from "./together-ended-session.ts";

/**
 * The pop-up that tells a guest their host ended the session (board 38): the host's chip and name,
 * and how far the group watched its film. A guest signed in here may keep watching the film on their
 * own from there, played as their own (WhoseFilm), the membership forgotten already; a guest by link
 * alone has no library to play it from, and has Close alone (the playback batch's plan, §1).
 */
export function SessionEndedDialog(props: {
  readonly ended: EndedSession;
  /** Whether the guest is signed in here, with a library to play the film from and read its title by. */
  readonly isSignedIn: boolean;
  readonly onClose: () => void;
}): JSX.Element {
  const { t } = useTranslation();
  const { navigation } = useServices();
  const { ended, onClose } = props;
  const heading = t("together.ended.heading", { host: ended.hostName });
  const { film } = ended;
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
          <button type="button" {...(keepWatching === null ? arrivalMark : {})} onClick={onClose}>
            {t("together.ended.close")}
          </button>
          {keepWatching}
        </>
      }
    >
      <Stack space="3">
        <Cluster space="3">
          <PersonChip
            letters={lettersOf([ended.hostName])[0] ?? "?"}
            joinOrder={ended.hostJoinOrder}
          />
          <h2>{heading}</h2>
        </Cluster>
        {film === undefined ? null : <WatchedUpTo film={film} isSignedIn={props.isSignedIn} />}
      </Stack>
    </ModalDialog>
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
