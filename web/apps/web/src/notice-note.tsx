// SPDX-License-Identifier: MPL-2.0

import { useEffect, useState, type JSX } from "react";
import { useTranslation } from "react-i18next";

import { arrivalMark } from "./focus-navigation.ts";
import { ModalDialog } from "./modal-dialog.tsx";
import { dismissNotice, useNoticeOnItsScreen, type Notice } from "./notice.ts";
import { ProblemReportDialog } from "./problem-report.tsx";
import type { ReportedPlayback } from "./reported-playback.ts";
import { useRoute } from "./services.ts";
import { SessionEndedDialog } from "./together-ended-code.tsx";
import { useTakeBack } from "./together-joining.ts";
import { useSeatElsewhere } from "./seat-elsewhere.ts";

/**
 * The tab's notice (notice.ts), a pop-up over the screen (the owner, 2026-10-29: the notice that a
 * Watch Together session ended "is a modal popup", not the note at the top of the page): the shared
 * modal dialog, its words and an OK a remote's arrows reach, closed too by a press outside it, Escape
 * and Back. It goes too once the screen it was first shown on changes. A notice of a session its host
 * ended is that session's own pop-up (SessionEndedDialog), told to a guest signed in, whom the shell
 * holds. A notice that offers Report a problem (D761 §8) has it beside its OK, focus on the OK:
 * chosen, the report's dialog replaces the notice, the player's state read as it opens, and closing
 * it brings the notice back (D538 §5). A notice of a guest's place moved away from this device is
 * the session's ended pop-up too, with Take back beside its Close (MovedAwayDialog, D870), but where
 * the seat's screen says it in its place, Take back and all (together-seat.tsx, D871 §10), it goes: a
 * signed-in guest's phone showed both, two Take backs, and the pop-up's stayed after the session ended
 * (the lead's staging walk, 2026-12-27).
 */
export function NoticeNote(): JSX.Element | null {
  const { t } = useTranslation();
  const notice = useNoticeOnItsScreen(JSON.stringify(useRoute()));
  const [reporting, setReporting] = useState<Reporting | undefined>(undefined);
  const isSaidBySeat = useIsSaidBySeat(notice);
  if (notice === undefined || isSaidBySeat) {
    return null;
  }
  const close = (): void => {
    dismissNotice(notice);
  };
  if (notice.ended !== undefined) {
    return <SessionEndedDialog ended={notice.ended} isSignedIn onClose={close} />;
  }
  if (notice.moved !== undefined) {
    return <MovedAwayDialog notice={notice} onClose={close} />;
  }
  const { report } = notice;
  return (
    <ModalDialog role="alertdialog" label={notice.text} onClose={close}>
      <p>{notice.text}</p>
      {report === undefined ? null : (
        <button
          type="button"
          onClick={() => {
            setReporting({ of: notice, playback: report() });
          }}
        >
          {t("problemReport.open")}
        </button>
      )}
      <button type="button" {...arrivalMark} onClick={close}>
        {t("notice.ok")}
      </button>
      {reporting?.of === notice ? (
        <ProblemReportDialog
          playback={reporting.playback}
          onClose={() => {
            setReporting(undefined);
          }}
        />
      ) : null}
    </ModalDialog>
  );
}

/**
 * Whether notice tells of a place moved away from here that the seat's screen says in its place
 * (together-seat.tsx), Take back and all; the notice withdrawn where it is, so it pops up no more.
 */
function useIsSaidBySeat(notice: Notice | undefined): boolean {
  const isSaidBySeat = useSeatElsewhere()?.isTakenFrom === true && notice?.moved !== undefined;
  useEffect(() => {
    if (isSaidBySeat) {
      dismissNotice(notice);
    }
  }, [isSaidBySeat, notice]);
  return isSaidBySeat;
}

/**
 * The pop-up of a signed-in guest's place moved away from this device, as the session's end tells it,
 * with Take back, which takes it back here whoever holds it now, signed in or not (D870); taken back,
 * the pop-up goes, and the guest is held to their session as one joined here is.
 */
function MovedAwayDialog(props: {
  readonly notice: Notice;
  readonly onClose: () => void;
}): JSX.Element {
  const { notice, onClose } = props;
  const takeBack = useTakeBack(notice.moved, onClose);
  return (
    <SessionEndedDialog
      ended={undefined}
      told={notice.text}
      isSignedIn
      onClose={onClose}
      takeBack={takeBack}
    />
  );
}

/** A report chosen from a notice: the notice, and the player's state as it was chosen. */
interface Reporting {
  readonly of: Notice;
  readonly playback: ReportedPlayback | undefined;
}
