// SPDX-License-Identifier: MPL-2.0

import type { components } from "@orpheum/sdk";
import { useState, type JSX } from "react";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";

import { arrivalMark } from "./focus-navigation.ts";
import { EndOfList } from "./end-of-list.tsx";
import { ActionChooser } from "./route-chooser.tsx";
import { Loaded } from "./loaded.tsx";
import { useLibraryFilesPages } from "./library-files-pages.ts";

/** One file the scanner saw, as the server sends it. */
export type SeenFile = components["schemas"]["FileBody"];

/** The filings to show: one, or every one (""). */
export type FilingChoice =
  "" | "listed" | "extra" | "attached" | "skipped" | "errored" | "unidentified";

const filingChoices: readonly FilingChoice[] = [
  "",
  "errored",
  "skipped",
  "unidentified",
  "extra",
  "attached",
  "listed",
];

/** A filing's name in the person's words; one this client does not know is shown as it is. */
export function filingName(t: TFunction, filing: string): string {
  return t(`filing.${filing}`, { defaultValue: filing });
}

/** Files with the same filing and reason, together: the complaint is never one file (D163). */
export interface ReasonGroup {
  readonly filing: string;
  readonly filingReason: string;
  readonly files: readonly SeenFile[];
}

/** Groups files by filing and reason, the largest group first. */
export function groupByReason(files: readonly SeenFile[]): ReasonGroup[] {
  const groups = new Map<string, { filing: string; filingReason: string; files: SeenFile[] }>();
  for (const file of files) {
    const filingReason = file.filingReason ?? "";
    const key = `${file.filing}\u0000${filingReason}`;
    const group = groups.get(key) ?? { filing: file.filing, filingReason, files: [] };
    group.files.push(file);
    groups.set(key, group);
  }
  return [...groups.values()].sort((first, second) => second.files.length - first.files.length);
}

/** The files grouped by why they were filed as they were, each group open to its paths. */
export function ReasonGroups(props: { readonly files: readonly SeenFile[] }): JSX.Element {
  const { t } = useTranslation();
  return (
    <div {...arrivalMark}>
      {groupByReason(props.files).map((group) => (
        <details key={`${group.filing}/${group.filingReason}`}>
          <summary>
            {t("files.group", {
              filing: filingName(t, group.filing),
              reason: group.filingReason === "" ? t("files.noReason") : group.filingReason,
              count: group.files.length,
            })}
          </summary>
          <ul>
            {group.files.map((file) => (
              <li key={file.id}>
                <code>{file.path}</code>
                {file.errorDetail === undefined ? null : (
                  <p>
                    {t("files.errorDetail", {
                      text: file.errorDetail.text,
                      owner: file.errorDetail.ownerUid,
                      group: file.errorDetail.groupGid,
                      mode: file.errorDetail.modeText,
                    })}
                  </p>
                )}
              </li>
            ))}
          </ul>
        </details>
      ))}
    </div>
  );
}

/** What the scanner saw in a library: every file, whatever became of it (D163). */
export function Files(props: { readonly libraryId: number }): JSX.Element {
  const { t } = useTranslation();
  const [filingFilter, setFilingFilter] = useState<FilingChoice>("");
  return (
    <section aria-labelledby="files-heading">
      <h1 id="files-heading">{t("files.heading")}</h1>
      <ActionChooser
        fieldLabel={t("common.show")}
        current={filingFilter === "" ? t("files.all") : filingName(t, filingFilter)}
        options={filingChoices.map((choice) => ({
          key: choice === "" ? "all" : choice,
          label: choice === "" ? t("files.all") : filingName(t, choice),
          isCurrent: choice === filingFilter,
          onChoose: () => {
            setFilingFilter(choice);
          },
        }))}
      />
      <FilePages
        key={`${String(props.libraryId)}/${filingFilter}`}
        libraryId={props.libraryId}
        filingFilter={filingFilter}
      />
    </section>
  );
}

/** One library's files of one filing, read a page at a time. */
function FilePages(props: {
  readonly libraryId: number;
  readonly filingFilter: FilingChoice;
}): JSX.Element {
  const pages = useLibraryFilesPages(props.libraryId, props.filingFilter);
  return (
    <Loaded
      resource={pages.loadedSoFar}
      render={(page) => (
        <>
          <ReasonGroups files={page.items} />
          {page.nextCursor === "" ? null : (
            <EndOfList onMore={pages.loadMore} isLoadingMore={pages.isLoadingMore} />
          )}
        </>
      )}
    />
  );
}
