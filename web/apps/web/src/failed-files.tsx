// SPDX-License-Identifier: MPL-2.0

import "./failed-files.css";

import type { Api, components } from "@orpheum/sdk";
import { useEffect, useState, type JSX } from "react";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";

import { camelKey } from "./catalogue-key.ts";
import { CopyButton } from "./copy-button.tsx";
import { dateTimeText } from "./date-time-text.ts";
import { arrivalMark, readThroughMark } from "./focus-navigation.ts";
import { Loaded } from "./loaded.tsx";
import { DialogClose, ModalDialog } from "./modal-dialog.tsx";
import { needsAttentionKey, readNeedsAttention } from "./needs-attention-read.ts";
import { dataOrThrow, throwIfRefused } from "./problem.ts";
import { useServices } from "./services.tsx";
import { useResource } from "./use-resource.ts";

/** One file and one thing that failed of it, as GET /failed-files lists it (D583). */
export type FailedFile = components["schemas"]["FailedFileBody"];

/** Reads the files that failed, the newest failure first. */
export async function readFailedFiles(api: Api): Promise<readonly FailedFile[]> {
  return dataOrThrow(await api.GET("/failed-files")).files ?? [];
}

/** Keeps that the admin has looked at the list: no file is unseen until one fails again. */
export async function lookAtFailedFiles(api: Api): Promise<void> {
  throwIfRefused(await api.PUT("/failed-files/looked-at"));
}

/**
 * The admin's list of files that failed (D583), beside Jobs: each file with what failed of it, when,
 * how many times and on which version, the error's first line, a button that shows the whole error in
 * a dialog, and Copy for the report, which copies the server's text of it: the file's id, never where it is. Opening the list is looking at it: once it
 * shows a file that failed since the admin last looked, the server is told, and what needs the admin
 * is read again, so its line of files that failed goes. The rows seen for the first time stay marked
 * New for this visit.
 */
export function FailedFiles(): JSX.Element {
  const { t } = useTranslation();
  const { api } = useServices();
  const [files] = useResource("failed-files", async () => await readFailedFiles(api));
  const [, readAttentionAgain] = useResource(
    needsAttentionKey,
    async () => await readNeedsAttention(api),
  );
  const isAnyUnseen = files.state === "loaded" && files.value.some((file) => file.isUnseen);
  useEffect(() => {
    if (isAnyUnseen) {
      // A look that is not kept leaves the line where it was, to be looked at again.
      lookAtFailedFiles(api).then(readAttentionAgain, () => undefined);
    }
  }, [api, isAnyUnseen, readAttentionAgain]);
  return (
    <section aria-labelledby="failed-files-heading">
      <h1 id="failed-files-heading">{t("failedFiles.heading")}</h1>
      <p>{t("failedFiles.about")}</p>
      <Loaded resource={files} render={(value) => <FailedFileList files={value} />} />
    </section>
  );
}

/** What failed of a file, with the kind of work where one is kept: "Playing (Making a film's chunks)". */
function whatText(t: TFunction, file: FailedFile): string {
  const what = t(`failedFiles.what.${file.what}`);
  if (file.kind === "") {
    return what;
  }
  const kind = t(`jobs.kind.${camelKey(file.kind)}`, { defaultValue: file.kind });
  return t("failedFiles.whatOfKind", { what, kind });
}

/** When a file failed: once, from a first to a last time, or at no time kept. */
function whenText(t: TFunction, file: FailedFile, language: string): string {
  if (file.lastAt === 0) {
    return t("failedFiles.noTime");
  }
  const last = dateTimeText(file.lastAt, language);
  return file.firstAt === file.lastAt
    ? t("failedFiles.at", { at: last })
    : t("failedFiles.fromTo", { first: dateTimeText(file.firstAt, language), last });
}

/** The rows, or that no file has failed. */
export function FailedFileList(props: { readonly files: readonly FailedFile[] }): JSX.Element {
  const { t } = useTranslation();
  if (props.files.length === 0) {
    return <p>{t("failedFiles.none")}</p>;
  }
  return (
    <ul className="failed-files">
      {props.files.map((file) => (
        <FailedFileRow key={`${String(file.fileId)}/${file.what}/${file.kind}`} file={file} />
      ))}
    </ul>
  );
}

/** An error's first line, which its row shows: the stylesheet cuts it where it runs past the row. */
function summaryOf(error: string): string {
  return error.trimStart().split("\n", 1)[0] ?? "";
}

/** The longest one-line error a row shows whole, wrapped, in place of the dialog. */
const wholeInRowMaxLength = 200;

/**
 * Whether a row shows the error whole: it is one line, and short enough to wrap in the row. Such a
 * row offers no "Show the whole error", whose dialog would show that same line (the owner,
 * 2026-11-30).
 */
function isWholeInRow(error: string): boolean {
  const whole = error.trim();
  return !whole.includes("\n") && whole.length <= wholeInRowMaxLength;
}

/**
 * One file that failed: which, where it is, what failed, when, how often and on which version, the
 * error's first line, "Show the whole error" where the row does not show it whole, which opens it in a dialog (FFmpeg's account of
 * a file runs to thousands of characters, which a remote walked past line by line; the owner,
 * 2026-11-30: "a short summary per line and a button to pop up the details"), and Copy for the
 * report, which copies the whole of it.
 */
function FailedFileRow(props: { readonly file: FailedFile }): JSX.Element {
  const { t, i18n } = useTranslation();
  const [isErrorShown, setIsErrorShown] = useState(false);
  const { file } = props;
  const isWhole = isWholeInRow(file.error);
  return (
    <li className="failed-files__file">
      <strong>
        {t("failedFiles.file", { id: file.fileId })}
        {file.isUnseen ? ` ${t("failedFiles.new")}` : null}
      </strong>
      <span>{file.path}</span>
      <span>{whatText(t, file)}</span>
      <span>
        {whenText(t, file, i18n.language)}{" "}
        {file.count === 1
          ? t("failedFiles.timesOne")
          : t("failedFiles.times", { count: file.count })}{" "}
        {file.version === ""
          ? t("failedFiles.noVersion")
          : t("failedFiles.version", { version: file.version })}
      </span>
      <p
        className={
          isWhole ? "failed-files__summary failed-files__summary--whole" : "failed-files__summary"
        }
      >
        {summaryOf(file.error)}
      </p>
      <div className="failed-files__actions">
        {isWhole ? null : (
          <>
            <button
              type="button"
              aria-haspopup="dialog"
              onClick={() => {
                setIsErrorShown(true);
              }}
            >
              {t("failedFiles.showError")}
            </button>{" "}
          </>
        )}
        <ReportCopy file={file} />
      </div>
      {isErrorShown ? (
        <ErrorDialog
          file={file}
          onClose={() => {
            setIsErrorShown(false);
          }}
        />
      ) : null}
    </li>
  );
}

/**
 * A file's whole error in a dialog over the page (ModalDialog): its text scrolls inside the dialog,
 * focus arriving on it, so a remote's Up and Down read it through before moving on
 * (readThroughMark); Copy for the report above it, where the person reads; Done, Back or Escape
 * close it, focus going back to the button that opened it (modal-layer.tsx).
 */
function ErrorDialog(props: {
  readonly file: FailedFile;
  readonly onClose: () => void;
}): JSX.Element {
  const { t } = useTranslation();
  const heading = t("failedFiles.errorHeading", { id: props.file.fileId });
  return (
    <ModalDialog
      label={heading}
      heading={heading}
      isWide
      onClose={props.onClose}
      footer={<DialogClose onClose={props.onClose} />}
    >
      <div className="failed-files__details">
        <div>
          <ReportCopy file={props.file} />
        </div>
        <section
          className="failed-files__error"
          aria-label={t("failedFiles.errorText")}
          // eslint-disable-next-line jsx-a11y-x/no-noninteractive-tabindex -- a text read by its arrows, as a scrolled region must be reachable by keys
          tabIndex={0}
          {...arrivalMark}
          {...readThroughMark}
        >
          <pre>{props.file.error}</pre>
        </section>
      </div>
    </ModalDialog>
  );
}

/**
 * Copy for the report, which copies the server's text of the file, the whole error in it; a browser
 * that refuses the copy is shown the text to select.
 */
function ReportCopy(props: { readonly file: FailedFile }): JSX.Element {
  const { t } = useTranslation();
  const [isReportShown, setIsReportShown] = useState(false);
  return (
    <>
      <CopyButton
        text={props.file.report}
        label={t("failedFiles.copy")}
        copiedNote={t("failedFiles.copied")}
        refusedNote={t("failedFiles.copyRefused")}
        onRefused={() => {
          setIsReportShown(true);
        }}
        isNoteSpaced
      />
      {isReportShown ? <pre className="failed-files__report">{props.file.report}</pre> : null}
    </>
  );
}
