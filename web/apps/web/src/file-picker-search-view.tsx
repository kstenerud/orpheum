// SPDX-License-Identifier: MPL-2.0

/**
 * The file picker's search as drawn (file-picker.md §6): the magnifier beside the path, the search
 * text in the path field's place, and the results in the list's, with what the search says of the
 * machines it walks. Every behaviour is file-picker-finding.ts's and the picker's hooks'; this draws
 * them.
 */

import "./file-picker-words.ts";

import type { TFunction } from "i18next";
import type { JSX } from "react";
import { useTranslation } from "react-i18next";

import type { FolderSearch, HostFinding } from "./file-picker-finding.ts";
import { actsAtOnceMark } from "./file-picker-focus.ts";
import { placeText, shownName, type PickerPlace } from "./file-picker-path.ts";
import { IconButton } from "./icon-button.tsx";
import { FolderIcon, SearchIcon } from "./icons.tsx";
import { StatusNote, type StatusNoteTold } from "./status-note.tsx";

/** The magnifier beside the path: search on, and off again (§2). It acts at once. */
export function SearchToggle(props: {
  readonly isOn: boolean;
  readonly isBusy: boolean;
  readonly onToggle: () => void;
}): JSX.Element {
  const { t } = useTranslation();
  return (
    <span className="file-picker__search-toggle" {...actsAtOnceMark}>
      <IconButton
        label={t("filePicker.search")}
        icon={<SearchIcon />}
        isPressed={props.isOn}
        isDisabled={props.isBusy}
        onClick={props.onToggle}
      />
    </span>
  );
}

/** What the search field's keys and leaving do, the hooks' (file-picker-hooks.ts). */
export interface SearchFieldMoves {
  readonly onKey: (key: string) => boolean;
  readonly onLeave: () => void;
}

/**
 * The search text, in the path field's place while search is on (§2): it takes the path field's
 * class, so Up from the first result and `/` come to it as they come to the path.
 */
export function SearchField(props: {
  readonly search: FolderSearch;
  readonly moves: SearchFieldMoves;
}): JSX.Element {
  const { t } = useTranslation();
  const { search, moves } = props;
  return (
    <input
      className="file-picker__path file-picker__search"
      type="search"
      enterKeyHint="search"
      aria-label={t("filePicker.searchText")}
      spellCheck={false}
      autoCapitalize="off"
      autoComplete="off"
      value={search.text}
      onChange={(event) => {
        search.edit(event.target.value);
      }}
      onKeyDown={(event) => {
        if (moves.onKey(event.key)) {
          event.preventDefault();
        }
      }}
      onBlur={moves.onLeave}
    />
  );
}

/** The results in the list's place, what is still to come above them and what was not searched below. */
export function SearchBody(props: {
  readonly search: FolderSearch;
  readonly isOneMachine: boolean;
  readonly onOpen: (place: PickerPlace) => void;
}): JSX.Element {
  const { t } = useTranslation();
  const { search } = props;
  const lines = searchedLines(t, search.findings);
  return (
    <div className="file-picker__body">
      <div className="file-picker__shown">
        <StatusNote told={searchTold(t, search)} />
      </div>
      {search.results.length === 0 ? null : (
        <ul className="file-picker__list" aria-label={t("filePicker.results")}>
          {search.results.map((place) => (
            <li key={`${place.hostName}:${place.path}`}>
              <ResultRow
                place={place}
                isOneMachine={props.isOneMachine}
                onPress={() => {
                  props.onOpen(place);
                }}
              />
            </li>
          ))}
        </ul>
      )}
      {lines.length === 0 && search.restCount === 0 ? null : (
        <div className="file-picker__left-out">
          {search.restCount === 0 ? null : (
            <p>{t("filePicker.searchRest", { count: search.restCount })}</p>
          )}
          {lines.map((line) => (
            <p key={line}>{line}</p>
          ))}
        </div>
      )}
    </div>
  );
}

/** A folder found: a row that opens it, its path written whole, its machine where there are two. */
function ResultRow(props: {
  readonly place: PickerPlace;
  readonly isOneMachine: boolean;
  readonly onPress: () => void;
}): JSX.Element {
  const { hostName, path } = props.place;
  const name = shownName(placeText(hostName, path, props.isOneMachine));
  return (
    <button
      type="button"
      className="file-picker__row file-picker__row--folder file-picker__row--found"
      data-row-key={`${hostName}:${path}`}
      aria-label={name}
      onClick={props.onPress}
      {...actsAtOnceMark}
    >
      <span className="file-picker__icon" aria-hidden="true">
        <FolderIcon />
      </span>
      <bdi className="file-picker__name">{name}</bdi>
    </button>
  );
}

/**
 * What is said in the list's place: too little typed to list anything, still looking with how many
 * folders so far, or that no folder ends so once every walk has ended; nothing over results found.
 */
function searchTold(t: TFunction, search: FolderSearch): StatusNoteTold | undefined {
  const looking = search.findings.filter((finding) => finding.state === "looking");
  if (looking.length > 0) {
    const count = search.findings.reduce((sum, finding) => sum + finding.paths.length, 0);
    return { kind: "loading", text: t("filePicker.stillLooking", { count }) };
  }
  if (search.isTooShort) {
    return search.text.trim() === ""
      ? undefined
      : { kind: "empty", text: t("filePicker.searchTooShort") };
  }
  return search.results.length === 0
    ? { kind: "empty", text: t("filePicker.noneFound") }
    : undefined;
}

/**
 * What was not searched, each said apart (§6): the folders that couldn't be read, each machine not
 * answering, and a walk that stopped at the most it looks at.
 */
function searchedLines(t: TFunction, findings: readonly HostFinding[]): string[] {
  const unread = findings.reduce((sum, finding) => sum + finding.unreadCount, 0);
  const lines: string[] = [];
  if (unread > 0) {
    lines.push(
      unread === 1 ? t("filePicker.unsearchedOne") : t("filePicker.unsearched", { count: unread }),
    );
  }
  for (const finding of findings) {
    if (finding.state === "notAnswering") {
      lines.push(t("filePicker.notSearched", { machine: finding.hostName }));
    }
  }
  if (findings.some((finding) => finding.state === "cut")) {
    lines.push(t("filePicker.searchCut"));
  }
  return lines;
}
