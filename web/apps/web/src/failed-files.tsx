// SPDX-License-Identifier: MPL-2.0

import "./failed-files.css";

import type { Api, components } from "@orpheum/sdk";
import { useEffect, useState, type JSX } from "react";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";

import { camelKey } from "./catalogue-key.ts";
import { CopyButton } from "./copy-button.tsx";
import { dateTimeText } from "./date-time-text.ts";
import { FoldedText } from "./folded-text.tsx";
import { Loaded } from "./loaded.tsx";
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
 * how many times and on which version, the error folded to its first lines, and Copy for the report, which copies the
 * server's text of it: the file's id, never where it is. Opening the list is looking at it: once it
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

/**
 * One file that failed: which, where it is, what failed, when, how often and on which version, the
 * error folded to its first lines with a button that shows it whole (FoldedText: FFmpeg's account of
 * a file runs to thousands of characters, which a remote walked past line by line), and Copy for the
 * report, which copies the whole of it, folded or not. A browser that refuses the copy is shown the
 * text to select.
 */
function FailedFileRow(props: { readonly file: FailedFile }): JSX.Element {
  const { t, i18n } = useTranslation();
  const [isReportShown, setIsReportShown] = useState(false);
  const { file } = props;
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
      <FoldedText
        text={file.error}
        more={t("failedFiles.errorMore")}
        less={t("failedFiles.errorLess")}
        className="failed-files__error"
        isPreformatted
      />
      <p>
        <CopyButton
          text={file.report}
          label={t("failedFiles.copy")}
          copiedNote={t("failedFiles.copied")}
          refusedNote={t("failedFiles.copyRefused")}
          onRefused={() => {
            setIsReportShown(true);
          }}
          isNoteSpaced
        />
      </p>
      {isReportShown ? <pre>{file.report}</pre> : null}
    </li>
  );
}
