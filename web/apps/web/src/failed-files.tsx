// SPDX-License-Identifier: MPL-2.0

import "./failed-files.css";

import { useState, type JSX } from "react";
import { Page } from "./page.tsx";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";

import { Card } from "./card.tsx";
import { camelKey } from "./catalogue-key.ts";
import { CopyButton } from "./copy-button.tsx";
import { dateTimeText } from "./date-time-text.ts";
import { useFailedFiles, useLooksAtFailuresShown, type FailedFile } from "./failed-files-read.ts";
import { arrivalMark, readThroughMark } from "./focus-navigation.ts";
import { Loaded } from "./loaded.tsx";
import { DialogClose, ModalDialog } from "./modal-dialog.tsx";
import { adminLibrariesCrumb } from "./upward.ts";

/**
 * Files with problems (D583, D832 §3), beneath Libraries: each file by its name, with where it is,
 * what failed of it, when, how many times and on which version, the error's first line, a button
 * that shows the whole error in a dialog, and Copy for the report, which copies the server's text of
 * it: the file's id, never where it is. Those that failed to play or scan come first. Opening the
 * list is looking at it, never opening Libraries: once it shows a file that failed since the admin
 * last looked, the server is told, and what needs the admin is read again, so its line goes. The
 * rows seen for the first time stay marked New for this visit.
 */
export function FailedFiles(): JSX.Element {
  const { t } = useTranslation();
  const { files, lookAt } = useFailedFiles();
  useLooksAtFailuresShown(files, lookAt);
  return (
    <Page
      heading={t("failedFiles.heading")}
      upward={{ crumbs: [adminLibrariesCrumb(t)], here: t("failedFiles.heading") }}
    >
      <p>{t("failedFiles.about")}</p>
      <Loaded resource={files} render={(value) => <FailedFileList files={value} />} />
    </Page>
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
  if (file.lastFailedAtMs === 0) {
    return t("failedFiles.noTime");
  }
  const last = dateTimeText(file.lastFailedAtMs, language);
  return file.firstFailedAtMs === file.lastFailedAtMs
    ? t("failedFiles.at", { at: last })
    : t("failedFiles.fromTo", { first: dateTimeText(file.firstFailedAtMs, language), last });
}

/** What failed of a file that comes first: the file did not play or scan, not only work beside it. */
const firstWhats: ReadonlySet<FailedFile["what"]> = new Set(["play", "scan"]);

/**
 * The files, those that failed to play or scan first, each part in the server's order (D832 §3):
 * a file that will not play matters more than one missing only its pictures, however newer.
 */
function inProblemOrder(files: readonly FailedFile[]): readonly FailedFile[] {
  return [
    ...files.filter((file) => firstWhats.has(file.what)),
    ...files.filter((file) => !firstWhats.has(file.what)),
  ];
}

/** The last part of a file's path, its name, which heads its row. */
function fileName(path: string): string {
  const parts = path.split(/[/\\]/u).filter((part) => part !== "");
  return parts.at(-1) ?? path;
}

/** The rows, or that no file has failed. */
export function FailedFileList(props: { readonly files: readonly FailedFile[] }): JSX.Element {
  const { t } = useTranslation();
  if (props.files.length === 0) {
    return <p>{t("failedFiles.none")}</p>;
  }
  return (
    <ul className="failed-files">
      {inProblemOrder(props.files).map((file) => (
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
 * One file with a problem: its name, where it is, what failed, when, how often and on which version, the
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
    <Card element="li" padding="normal" space="1">
      <strong dir="auto">
        {fileName(file.path)}
        {file.isUnseen ? ` ${t("failedFiles.new")}` : null}
      </strong>
      <span dir="auto">{file.path}</span>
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
    </Card>
  );
}

/**
 * A file's whole error in a dialog over the page (ModalDialog): its text scrolls inside the dialog,
 * focus arriving on it, so a remote's Up and Down read it through before moving on
 * (readThroughMark); Copy for the report above it, where the person reads; Done, Back or Escape
 * close it, focus going back to the button that opened it (modal-layer.ts).
 */
function ErrorDialog(props: {
  readonly file: FailedFile;
  readonly onClose: () => void;
}): JSX.Element {
  const { t } = useTranslation();
  const heading = t("failedFiles.errorHeading", { name: fileName(props.file.path) });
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
