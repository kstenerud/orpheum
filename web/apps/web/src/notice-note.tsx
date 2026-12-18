// SPDX-License-Identifier: MPL-2.0

import type { JSX } from "react";
import { useTranslation } from "react-i18next";

import { ModalDialog } from "./modal-dialog.tsx";
import { dismissNotice, useNoticeOnItsScreen } from "./notice.ts";
import { useRoute } from "./services.ts";
import { SessionEndedDialog } from "./together-ended-code.tsx";

/**
 * The tab's notice (notice.ts), a pop-up over the screen (the owner, 2026-10-29: the notice that a
 * Watch Together session ended "is a modal popup", not the note at the top of the page): the shared
 * modal dialog, its words and an OK a remote's arrows reach, closed too by a press outside it, Escape
 * and Back. It goes too once the screen it was first shown on changes. A notice of a session its host
 * ended is that session's own pop-up (SessionEndedDialog), told to a guest signed in, whom the shell
 * holds.
 */
export function NoticeNote(): JSX.Element | null {
  const { t } = useTranslation();
  const notice = useNoticeOnItsScreen(JSON.stringify(useRoute()));
  if (notice === undefined) {
    return null;
  }
  const close = (): void => {
    dismissNotice(notice);
  };
  if (notice.ended !== undefined) {
    return <SessionEndedDialog ended={notice.ended} isSignedIn onClose={close} />;
  }
  return (
    <ModalDialog role="alertdialog" label={notice.text} onClose={close}>
      <p>{notice.text}</p>
      <button type="button" onClick={close}>
        {t("notice.ok")}
      </button>
    </ModalDialog>
  );
}
