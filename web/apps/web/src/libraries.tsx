// SPDX-License-Identifier: MPL-2.0

import "./libraries-words.ts";

import "./libraries.css";

import type { components } from "@orpheum/sdk/gen/api";
import type { TFunction } from "i18next";
import { useState, type JSX, type ReactNode } from "react";
import { Page } from "./page.tsx";
import { useTranslation } from "react-i18next";

import { arrivalMark } from "./focus-navigation.ts";
import { RescanQuestion } from "./rescan-action.tsx";
import { useRescanEverything } from "./rescan-everything.ts";
import { problemText } from "./problem.ts";
import { filingName } from "./files.tsx";
import { Cluster } from "./layout.tsx";
import { LibrariesToFix } from "./libraries-to-fix.tsx";
import { Link } from "./link.tsx";
import { Loaded } from "./loaded.tsx";
import { RecordRow } from "./record-row.tsx";
import { useLibrariesManagedRead } from "./libraries-reached.ts";

/** A library, as an admin sees it. */
export type Library = components["schemas"]["LibraryBody"];

/** What a library holds, in a word or two, by its kind. */
const kindKeys = {
  film: "libraries.summaryMovies",
  series: "libraries.summaryShows",
  other: "libraries.summaryOther",
} as const;

/**
 * A library's rescans as they run (D357 §5): scanning first, then how many of the films and series
 * listed were matched again.
 */
export function RescanProgress(props: {
  readonly rescan: NonNullable<Library["rescan"]>;
}): JSX.Element {
  const { t } = useTranslation();
  const { rescan } = props;
  return (
    <output>
      {rescan.isScanning && rescan.itemCount === 0
        ? t("libraries.rescanScanning")
        : t("libraries.rescanMatching", { matched: rescan.matchedCount, count: rescan.itemCount })}
    </output>
  );
}

/** A library's files counted by filing, when the admin sees them. */
export function FilingCounts(props: { readonly library: Library }): JSX.Element | null {
  const { t } = useTranslation();
  const filingCounts = Object.entries(props.library.fileCountsByFiling ?? {});
  if (filingCounts.length === 0) {
    return null;
  }
  return (
    <p>
      {filingCounts
        .map(([filing, count]) => t("libraries.filing", { filing: filingName(t, filing), count }))
        .join(" · ")}
    </p>
  );
}

/** How a library notices changes, in a few words (D184). */
function changeDetectionText(t: TFunction, library: Library): string {
  switch (library.changeDetection) {
    case "watch":
      return t("libraries.summaryWatched");
    case "interval":
      return t("libraries.summaryInterval", { hours: library.checkEveryHours });
    case "manual":
      return t("libraries.summaryManual");
  }
}

/**
 * A library at a glance (D361 §1): what it holds, how many titles, which the navigation's list of
 * libraries leaves to this page (D723 §5), how many folders it reads, how it notices changes, and
 * whether a scan of it runs now.
 */
export function LibrarySummary(props: { readonly library: Library }): JSX.Element {
  const { t } = useTranslation();
  const { library } = props;
  const roots = library.roots ?? [];
  const parts = [
    t(kindKeys[library.kind]),
    ...(library.titleCount === undefined
      ? []
      : [t("libraries.summaryTitles", { count: library.titleCount })]),
    t("libraries.summaryFolders", { count: roots.length }),
    changeDetectionText(t, library),
    ...(roots.some((root) => root.scan !== undefined) ? [t("libraries.summaryScanning")] : []),
  ];
  return <p className="libraries__summary">{parts.join(" · ")}</p>;
}

/**
 * One library in the list, a row (K20, D832 §1): its name, which leads to its own page, where its
 * folders, their problems and its files by filing are; how many titles it holds; how it notices
 * changes; and a rescan running.
 */
function LibraryRow(props: { readonly library: Library }): JSX.Element {
  const { t } = useTranslation();
  const { library } = props;
  return (
    <RecordRow
      look="card"
      align="baseline"
      title={
        <Link to={{ screen: "library", libraryId: library.id }} className="libraries__name">
          {library.name}
        </Link>
      }
    >
      {library.titleCount === undefined ? null : (
        <span>{t("libraries.summaryTitles", { count: library.titleCount })}</span>
      )}
      <span className="libraries__summary">{changeDetectionText(t, library)}</span>
      {library.rescan === undefined ? null : <RescanProgress rescan={library.rescan} />}
    </RecordRow>
  );
}

/**
 * "Rescan everything": every library, whatever it holds, read again entirely, every file changed on
 * disk or not (D392), then each film and series in it matched again from its files, in the
 * background (D357 §1, D535 §4, §5). It says how many started. It draws the page's paragraph of
 * actions, the others first, and its question after the paragraph, which cannot hold a dialog.
 */
export function RescanEverything(props: {
  readonly onStarted: () => void;
  /** The page's other actions, before it in the paragraph. */
  readonly children: ReactNode;
}): JSX.Element {
  const { t } = useTranslation();
  const [note, setNote] = useState("");
  const [isAsking, setIsAsking] = useState(false);
  const rescanning = useRescanEverything((cause) => problemText(t, cause));
  return (
    <>
      <Cluster element="p" space="3">
        {props.children}{" "}
        <button
          type="button"
          title={t("libraries.rescanHelp")}
          disabled={rescanning.isBusy}
          onClick={() => {
            setIsAsking(true);
          }}
        >
          {t("libraries.rescanEverything")}
        </button>
        {note === "" ? null : <output>{note}</output>}
        {rescanning.problem === undefined ? null : <output>{rescanning.problem}</output>}
      </Cluster>
      {isAsking ? (
        <RescanQuestion
          isLong
          onClose={() => {
            setIsAsking(false);
          }}
          onRescan={(isDiscarding) => {
            setNote("");
            rescanning.rescan(isDiscarding, (startedCount) => {
              setNote(t("libraries.rescanEverythingStarted", { count: startedCount }));
              props.onStarted();
            });
          }}
        />
      ) : null}
    </>
  );
}

/**
 * The admin's Libraries page (D361 §1, D832 §1): creating a library, on a page of its own, and
 * rescanning every one (D357), then To fix, everything wrong with the collection, then each library
 * a row leading to its own page to manage it, kept up to date as scans and rescans run.
 */
export function Libraries(): JSX.Element {
  const { t } = useTranslation();
  // A reading of its own, each library's titles counted, which the shell's carries not (D723 §5).
  const { libraries, readAgain: reload } = useLibrariesManagedRead();
  return (
    <Page heading={t("libraries.heading")}>
      <RescanEverything onStarted={reload}>
        <Link to={{ screen: "new-library" }} className="libraries__create">
          {t("libraries.createHeading")}
        </Link>
      </RescanEverything>
      <LibrariesToFix />
      <Loaded
        resource={libraries}
        render={(value) =>
          value.length === 0 ? (
            <p>{t("libraries.none")}</p>
          ) : (
            <ul className="libraries__list" {...arrivalMark}>
              {value.map((library) => (
                <LibraryRow key={library.id} library={library} />
              ))}
            </ul>
          )
        }
      />
    </Page>
  );
}
