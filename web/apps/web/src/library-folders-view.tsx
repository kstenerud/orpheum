// SPDX-License-Identifier: MPL-2.0

import "./file-picker-words.ts";
import "./library-folders.css";

import {
  useEffect,
  useId,
  useRef,
  useState,
  type JSX,
  type ReactNode,
  type RefObject,
} from "react";
import { useTranslation } from "react-i18next";

import type { SearchedHost } from "./file-picker-finding.ts";
import {
  actsAtOnceMark,
  useListCommands,
  usePathEndShown,
  usePickerArrival,
  usePickerKeys,
} from "./file-picker-focus.ts";
import { usePickerSearch, type PickerSearch } from "./file-picker-search-keys.ts";
import { FileRowButton, PathField, type PathFieldDraft } from "./file-picker-parts.tsx";
import { cleanPath } from "./file-picker-path.ts";
import { SearchBody, SearchField, SearchToggle } from "./file-picker-search-view.tsx";
import { IconButton } from "./icon-button.tsx";
import { FolderIcon, RowArrowIcon, VideoFileIcon, WatchedIcon } from "./icons.tsx";
import { useCommands } from "./input-told.ts";
import { MoreActions, type MoreAction } from "./more-actions.tsx";
import { openMoreOf } from "./more-actions-open.ts";
import { StatusNote, type StatusNoteTold } from "./status-note.tsx";

/** One row of Browse: a folder or a video file (D539 §1). */
export interface BrowseRow {
  /** Its key among the rows of its folder: `folder:` and its path, `video:` and its file id. */
  readonly key: string;
  readonly kind: "folder" | "video";
  /** Its whole name, which is its name for a screen reader too. */
  readonly name: string;
  /** The line under its name: a video's title and year. */
  readonly under?: string | undefined;
  /** What it says at its end: "312 videos", a video's length. */
  readonly details?: string | undefined;
  /** How far into it its person is, in percent, while they have started it and not finished. */
  readonly percent?: number | undefined;
  /** Whether its person watched it, or a folder's every video. */
  readonly isWatched?: boolean | undefined;
  readonly onOpen: () => void;
  /** Its More menu's actions; none for no ⋯ button. */
  readonly more?: readonly MoreAction[] | undefined;
}

/** What Browse shows under its bar: the folder while it is read, its rows, or a state. */
export type BrowseShown =
  | { readonly kind: "loading" }
  | {
      readonly kind: "listed";
      readonly rows: readonly BrowseRow[];
      /** What it says where there are no rows: "No videos in Summer". */
      readonly empty: StatusNoteTold;
    }
  | { readonly kind: "told"; readonly told: StatusNoteTold };

/** How long focus rests on a row before the side panel shows it (D539 §5). */
const sidePanelRestMs = 150;

/**
 * Browse (D539 §3), drawn from the file picker's set (file-picker.md §12): ‹, the path field and the
 * magnifier over one list of rows, folders first, then videos; a state in the list's place, the bar
 * staying, so there is always a way up; on a wide screen a side panel beside the list telling the row
 * focus rested on (§5). The path is written from the library's top, "/" being its top: a typed one
 * opens at Enter. ‹ and Back go up one folder, and end a search first, as the picker's do (§2).
 */
export function BrowseFolder(props: {
  /** The folder shown, its path below the library's top; undefined for the top. */
  readonly folder: string | undefined;
  /** Its name, the library's at its top: the list's name for a screen reader. */
  readonly here: string;
  readonly shown: BrowseShown;
  /** The row focus arrives on: the folder it came up from; else the first. */
  readonly cameFrom?: string | undefined;
  /** Up one folder; undefined at the library's top. */
  readonly onUp: (() => void) | undefined;
  /** A folder opened by its path, typed or found; undefined for the top. */
  readonly onOpenFolder: (folder: string | undefined) => void;
  /** What search walks: the library's folders. */
  readonly searchHosts: readonly SearchedHost[];
  /** The side panel's content for the row focus rested on (wide); none for no panel. */
  readonly side?: ((row: BrowseRow | undefined) => ReactNode) | undefined;
}): JSX.Element {
  const { t } = useTranslation();
  const rootRef = useRef<HTMLDivElement>(null);
  const pathRef = useRef<HTMLInputElement>(null);
  const { shown, onUp, onOpenFolder } = props;
  const path = useBrowsePath(props.folder, onOpenFolder);
  const search = usePickerSearch(rootRef, {
    hosts: props.searchHosts,
    path,
    moves: {
      go: (place) => {
        onOpenFolder(folderOf(place.path));
      },
    },
  });
  usePickerArrival(rootRef, `${props.folder ?? ""}/${shown.kind}`, props.cameFrom);
  useListCommands(rootRef);
  usePickerKeys(rootRef);
  usePathEndShown(pathRef, path.text, path.isEdited);
  const up = search.isOn ? search.close : onUp;
  useCommands(rootRef, (detail, event) => {
    if (detail.command === "back" && up !== undefined) {
      event.preventDefault();
      up();
    }
  });
  const rows = shown.kind === "listed" ? shown.rows : [];
  return (
    <div
      ref={rootRef}
      className={`library-folders${props.side === undefined ? "" : " library-folders--with-side"}`}
    >
      <BrowseBar search={search} path={path} pathRef={pathRef} up={up} />
      {search.isOn ? (
        <SearchBody search={search} isOneMachine onOpen={search.open} />
      ) : (
        <BrowseBody shown={shown} here={props.here} cameFrom={props.cameFrom} side={props.side} />
      )}
      <output className="file-picker__told" aria-live="polite">
        {shown.kind === "listed"
          ? t("fileBrowser.opened", { folder: props.here, count: rows.length })
          : null}
      </output>
    </div>
  );
}

/** The bar: ‹, the search's text while search is on, else the path field, and the magnifier. */
function BrowseBar(props: {
  readonly search: PickerSearch;
  readonly path: PathFieldDraft & { readonly clear: () => void };
  readonly pathRef: RefObject<HTMLInputElement | null>;
  readonly up: (() => void) | undefined;
}): JSX.Element {
  const { t } = useTranslation();
  const { search, path, up } = props;
  return (
    <div className="file-picker__bar">
      <span className="file-picker__up" {...actsAtOnceMark}>
        <IconButton
          label={t("filePicker.up")}
          icon={<RowArrowIcon direction="back" />}
          isDisabled={up === undefined}
          onClick={() => {
            path.clear();
            up?.();
          }}
        />
      </span>
      {search.isOn ? (
        <SearchField search={search} moves={search} />
      ) : (
        <PathField path={path} pathRef={props.pathRef} />
      )}
      <SearchToggle isOn={search.isOn} isBusy={false} onToggle={search.onToggle} />
    </div>
  );
}

/** A path from the library's top, "/2024/Summer", as the folder its route names; "/" the top. */
function folderOf(path: string): string | undefined {
  const folder = cleanPath(path).slice(1);
  return folder === "" ? undefined : folder;
}

/** Browse's path field: the folder's path from the library's top, until something else is typed. */
function useBrowsePath(
  folder: string | undefined,
  onOpen: (folder: string | undefined) => void,
): PathFieldDraft & { readonly isEdited: boolean; readonly clear: () => void } {
  const shownPath = `/${folder ?? ""}`;
  // What is typed, kept while the folder it was typed at is the one shown.
  const [typed, setTyped] = useState<{ readonly at: string; readonly text: string }>();
  const edited = typed?.at === shownPath ? typed.text : undefined;
  const clear = (): void => {
    setTyped(undefined);
  };
  return {
    text: edited ?? shownPath,
    isEdited: edited !== undefined,
    edit: (text) => {
      setTyped({ at: shownPath, text });
    },
    submit: () => {
      clear();
      onOpen(folderOf(edited ?? shownPath));
    },
    tab: () => undefined,
    leave: clear,
    clear,
  };
}

/** The list, or the state in its place, and the side panel beside them. */
function BrowseBody(props: {
  readonly shown: BrowseShown;
  readonly here: string;
  readonly cameFrom: string | undefined;
  readonly side: ((row: BrowseRow | undefined) => ReactNode) | undefined;
}): JSX.Element {
  const [rested, setRested] = useState<BrowseRow | undefined>(undefined);
  const onRest = useRest(setRested);
  const { shown } = props;
  const rows = shown.kind === "listed" ? shown.rows : [];
  return (
    <div className="library-folders__body">
      <div className="library-folders__main">
        <BrowseList shown={shown} here={props.here} cameFrom={props.cameFrom} onRest={onRest} />
      </div>
      {props.side === undefined ? null : (
        <aside className="library-folders__side" aria-hidden="true">
          {props.side(rows.find((row) => row.key === rested?.key))}
        </aside>
      )}
    </div>
  );
}

/** The folder's rows, or what is said in their place: that it is read, a problem, that it is empty. */
function BrowseList(props: {
  readonly shown: BrowseShown;
  readonly here: string;
  readonly cameFrom: string | undefined;
  readonly onRest: (row: BrowseRow) => void;
}): JSX.Element {
  const { t } = useTranslation();
  const { shown } = props;
  const told = toldOf(shown, t("filePicker.loading"));
  if (told !== undefined || shown.kind !== "listed") {
    return <div className="file-picker__shown">{told && <StatusNote told={told} />}</div>;
  }
  const arrival = shown.rows.find((row) => row.key === props.cameFrom) ?? shown.rows[0];
  return (
    <ul className="file-picker__list" aria-label={props.here}>
      {shown.rows.map((row) => (
        <BrowseEntry key={row.key} row={row} isArrival={row === arrival} onRest={props.onRest} />
      ))}
    </ul>
  );
}

/** What is said in the list's place: that the folder is read, a state, or that it has nothing. */
function toldOf(shown: BrowseShown, loading: string): StatusNoteTold | undefined {
  switch (shown.kind) {
    case "loading":
      return { kind: "loading", text: loading };
    case "told":
      return shown.told;
    case "listed":
      return shown.rows.length === 0 ? shown.empty : undefined;
  }
}

/**
 * One row (D539 §1): one press, its whole name its name for a screen reader, what it says under and
 * after its name read after it; a video's ⋯ beside it, which a right click or a long press opens too.
 */
function BrowseEntry(props: {
  readonly row: BrowseRow;
  readonly isArrival: boolean;
  readonly onRest: (row: BrowseRow) => void;
}): JSX.Element {
  const { t } = useTranslation();
  const { row } = props;
  const underId = useId();
  const aboutId = useId();
  const hasMore = row.more !== undefined && row.more.length > 0;
  return (
    <li className="library-folders__entry">
      <FileRowButton
        kind={row.kind}
        rowKey={row.key}
        name={row.name}
        icon={row.kind === "folder" ? <FolderIcon /> : <VideoFileIcon />}
        under={row.under === undefined ? undefined : { id: underId, text: row.under }}
        describedBy={row.under === undefined ? aboutId : `${underId} ${aboutId}`}
        isArrival={props.isArrival}
        onPress={row.onOpen}
        onFocus={() => {
          props.onRest(row);
        }}
        onContextMenu={openMoreOf}
      >
        <RowDetails row={row} id={aboutId} />
      </FileRowButton>
      {hasMore ? (
        <MoreActions
          actions={row.more ?? []}
          label={t("fileBrowser.more", { name: row.name })}
          className="library-folders__more"
        />
      ) : null}
    </li>
  );
}

/** What a row says after its name: its details, how much of it is watched, or that it all is. */
function RowDetails(props: { readonly row: BrowseRow; readonly id: string }): JSX.Element {
  const { t } = useTranslation();
  const { row } = props;
  return (
    <span id={props.id} className="library-folders__details">
      {row.details === undefined ? null : <span>{row.details}</span>}
      {row.percent === undefined || row.isWatched === true ? null : (
        <span className="library-folders__progress">
          <progress value={row.percent} max={100} aria-hidden="true" />
          <span className="library-folders__said">
            {t("fileBrowser.percentWatched", { percent: row.percent })}
          </span>
        </span>
      )}
      {row.isWatched === true ? (
        <span className="library-folders__watched">
          <WatchedIcon />
          <span className="library-folders__said">
            {row.kind === "folder" ? t("fileBrowser.allWatched") : t("fileBrowser.watched")}
          </span>
        </span>
      ) : null}
    </span>
  );
}

/** A row focus rested on for sidePanelRestMs, told to onRested; a move before then starts again. */
function useRest<Row>(onRested: (row: Row | undefined) => void): (row: Row) => void {
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(
    () => () => {
      clearTimeout(timerRef.current);
    },
    [],
  );
  return (row) => {
    clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      onRested(row);
    }, sidePanelRestMs);
  };
}
