// SPDX-License-Identifier: MPL-2.0

import "./report-send.css";

import type { TFunction } from "i18next";
import { useState, type JSX } from "react";
import { useTranslation } from "react-i18next";

import { ButtonByRole } from "./button-by-role.tsx";
import { ConfirmButton } from "./confirm-button.tsx";
import { ModalDialog } from "./modal-dialog.tsx";
import { ApiProblem, providerProblemText } from "./problem.ts";
import { useReportSending, type ReportSending, type ReportToSend } from "./report-sending.ts";
import { RequestWait } from "./request-wait.tsx";
import { StatusNote } from "./status-note.tsx";

/**
 * "Send to the developer", beside a filing or problem report's Copy and Delete (D920): pressed, it
 * reads the report as it would be sent and opens a dialog that shows that text, read only, and Send,
 * which asks first, as a report sent cannot be taken back; then it says how the send went. Only an
 * admin sees the places it is in, and the server sends only for an admin.
 */
export function SendReportButton(props: {
  readonly report: ReportToSend;
  /** What a screen reader says of the button, where its label alone does not name the report. */
  readonly labelForReader?: string;
}): JSX.Element {
  const { t } = useTranslation();
  const [isOpen, setIsOpen] = useState(false);
  const sending = useReportSending(props.report, (cause) => sendProblemText(t, cause));
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-label={props.labelForReader}
        onClick={() => {
          if (sending.sentAs === undefined) {
            sending.read();
          }
          setIsOpen(true);
        }}
      >
        {t("reportSend.open")}
      </button>
      {isOpen ? (
        <SendReportDialog
          sending={sending}
          onClose={() => {
            setIsOpen(false);
          }}
        />
      ) : null}
    </>
  );
}

/** Why a read or a send failed: the report changed since it was shown, or the project's refusal. */
function sendProblemText(t: TFunction, cause: unknown): string {
  if (cause instanceof ApiProblem && cause.code === "stale") {
    return t("reportSend.changed");
  }
  return providerProblemText(t, cause, "reportSend.providerReason");
}

/** The dialog: the text to be sent, read only, where it goes, Send, and how the send went. */
function SendReportDialog(props: {
  readonly sending: ReportSending;
  readonly onClose: () => void;
}): JSX.Element {
  const { t } = useTranslation();
  const { sent, sentAs, reading, sending } = props.sending;
  return (
    <ModalDialog
      label={t("reportSend.heading")}
      heading={t("reportSend.heading")}
      isWide
      onClose={props.onClose}
      footer={
        <>
          <ButtonByRole onClick={props.onClose}>
            {sentAs === undefined ? t("dialog.cancel") : t("dialog.done")}
          </ButtonByRole>
          {sent === undefined || sentAs !== undefined ? null : (
            <ConfirmButton
              label={t("reportSend.send")}
              question={t("reportSend.question")}
              consequence={t("reportSend.consequence", { to: sent.sendsTo })}
              confirmLabel={t("reportSend.confirm")}
              isDisabled={sending.isBusy || sending.retryInSeconds !== undefined}
              onConfirm={props.sending.send}
            />
          )}
        </>
      }
    >
      {reading.isBusy ? <output>{t("reportSend.reading")}</output> : null}
      {reading.problem === undefined ? null : (
        <StatusNote told={{ kind: "problem", text: reading.problem }} />
      )}
      {sent === undefined ? null : (
        <>
          <p>{t("reportSend.what", { to: sent.sendsTo })}</p>
          <textarea
            className="report-send__text"
            readOnly
            rows={12}
            value={sent.markdown}
            aria-label={t("reportSend.text")}
          />
        </>
      )}
      <RequestWait requestState={sending} provider={t("reportSend.provider")} />
      {sending.problem === undefined ? null : (
        <StatusNote told={{ kind: "problem", text: sending.problem }} />
      )}
      {sentAs === undefined ? null : (
        <StatusNote told={{ kind: "success", text: t("reportSend.sentAs", { id: sentAs }) }} />
      )}
    </ModalDialog>
  );
}
