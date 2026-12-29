// SPDX-License-Identifier: MPL-2.0

/**
 * The file picker (file-picker.md §3): a large dialog that walks a media machine's folders and gives
 * the page one place, a folder or a file. The list is the picker's body, the whole width; ‹ alone goes
 * up; the path field opens a typed path; every path it can't use, and the page's refusal, the
 * requestor says (file-picker-requestor.tsx, D884 §1), the chooser keeping no status line (D884 §3);
 * one button uses what is open or marked, a typed path opened first (D883, D884 §4). Every behaviour is its hooks'
 * (file-picker-hooks.ts); this draws them.
 */

import "./file-picker.css";
import "./file-picker-words.ts";

import type { TFunction } from "i18next";
import type { JSX, MouseEvent, RefObject } from "react";
import { useTranslation } from "react-i18next";

import { BusyGroup } from "./busy-group.tsx";
import { confidenceOf, type EvidenceShown } from "./file-picker-evidence.ts";
import { PickerEvidence, pickerGridClassOf, pickerSizeOf } from "./file-picker-evidence-panel.tsx";

import { actsAtOnceMark, usePathFocusAfterOk } from "./file-picker-focus.ts";
import {
  useFilePicker,
  type FilePickerProps,
  type PickerRow,
  type PickerWants,
} from "./file-picker-hooks.ts";
import type { PathDraft, PickerMoves, Suggestion } from "./file-picker-model.ts";
import { placeText, shownName, type PickerPlace } from "./file-picker-path.ts";
import { PickerRequestor } from "./file-picker-requestor.tsx";
import {
  canGoUp,
  openHostName,
  type PickerHost,
  type PickerListing,
  type PickerState,
  type PickerVolume,
} from "./file-picker-state.ts";
import { pickerChoice, type PickerRows } from "./file-picker-rows.ts";
import { arrivalMark } from "./focus-navigation.ts";
import { IconButton } from "./icon-button.tsx";
import { FolderIcon, MachineIcon, RowArrowIcon, VideoFileIcon } from "./icons.tsx";
import { ModalDialog } from "./modal-dialog.tsx";
import { StatusNote, type StatusNoteTold } from "./status-note.tsx";

export type { FilePickerProps, PickerWants } from "./file-picker-hooks.ts";

/** The file picker, and the requestor over it where a typed path answered with a note (D883). */
export function FilePicker(props: FilePickerProps): JSX.Element {
  const { rootRef, pathRef, ...picker } = useFilePicker(props);
  const { state, moves, path } = picker;
  const focusPathAfterOk = usePathFocusAfterOk(pathRef);
  return (
    <>
      <ModalDialog
        label={props.label}
        heading={props.label}
        {...pickerSizeOf(props.evidenceOf)}
        shouldFocusFirstField={false}
        onClose={picker.close}
        onBack={picker.isBackHeld}
      >
        <div className="file-picker" ref={rootRef}>
          <BusyGroup isBusy={picker.isBusy}>
            <div className={pickerGridClassOf(props.evidenceOf)}>
              <PickerHead
                state={state}
                path={path}
                pathRef={pathRef}
                moves={moves}
                isBusy={picker.isBusy}
              />
              <PickerButtons
                state={state}
                wants={props.wants}
                path={path}
                evidence={picker.evidence}
                onUse={picker.use}
                onCancel={picker.close}
              />
              <Suggestions suggestions={picker.suggestions} path={path} moves={moves} />
              <PickerBody picker={picker} hosts={props.hosts} />
              <PickerEvidence evidence={picker.evidence} moves={moves} />
            </div>
          </BusyGroup>
          <output className="file-picker__told" aria-live="polite">
            {picker.told}
          </output>
        </div>
      </ModalDialog>
      {/* Drawn beside the picker, not in it: it stacks over the picker while it is open (D885 §1), and
          its keys and focus are its own, not the picker's. */}
      <PickerRequestor
        state={state}
        hosts={props.hosts}
        pageRefusal={picker.refusal}
        path={path}
        moves={moves}
        onOk={() => {
          path.clear();
          moves.dismissNote();
          picker.dismissRefusal();
          focusPathAfterOk();
        }}
      />
    </>
  );
}

/** What the picker's hook gives the view, its refs taken out. */
type PickerParts = Omit<ReturnType<typeof useFilePicker>, "rootRef" | "pathRef">;

/** The list, and what is shown where it would be and what it leaves out. */
function PickerBody(props: {
  readonly picker: PickerParts;
  readonly hosts: readonly PickerHost[];
}): JSX.Element {
  const { picker } = props;
  const { state, moves } = picker;
  return (
    <div className="file-picker__body">
      <PickerShown
        state={state}
        rows={picker.rows}
        hosts={props.hosts}
        moves={moves}
        waitingSeconds={picker.waitingSeconds}
      />
      <PickerList state={state} rows={picker.rows.rows} onPress={picker.pressRow} />
      <LeftOut state={state} rows={picker.rows} onShowAll={moves.showAll} />
    </div>
  );
}

/** Whether the picker writes places without their machine: there is one machine. */
function isOneMachine(state: PickerState): boolean {
  return state.hosts.length === 1;
}

/**
 * ‹, the path field, and the line naming the machine where there are several (§3.1): one machine is
 * never named (ui.md rule 16).
 */
function PickerHead(props: {
  readonly state: PickerState;
  readonly path: PathDraft;
  readonly pathRef: RefObject<HTMLInputElement | null>;
  readonly moves: PickerMoves;
  readonly isBusy: boolean;
}): JSX.Element {
  const { t } = useTranslation();
  const { state, path, moves, pathRef } = props;
  const machine = isOneMachine(state) ? undefined : openHostName(state.view);
  return (
    <div className="file-picker__head">
      {machine === undefined ? null : (
        <p className="file-picker__on">{t("filePicker.on", { machine })}</p>
      )}
      <div className="file-picker__bar">
        {/* A button by role, which the busy fieldset does not disable: so it is told isBusy. */}
        <span className="file-picker__up" {...actsAtOnceMark}>
          <IconButton
            label={t("filePicker.up")}
            icon={<RowArrowIcon direction="back" />}
            isDisabled={!canGoUp(state) || props.isBusy}
            onClick={() => {
              path.clear();
              moves.up();
            }}
          />
        </span>
        <input
          ref={pathRef}
          className="file-picker__path"
          type="text"
          aria-label={t("filePicker.path")}
          spellCheck={false}
          autoCapitalize="off"
          autoComplete="off"
          value={path.text}
          onChange={(event) => {
            path.edit(event.target.value);
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              path.submit();
            } else if (event.key === "Tab") {
              path.tab();
            }
          }}
          onBlur={path.leave}
        />
      </div>
    </div>
  );
}

/** The folders that fit what is typed, each a button opening it. */
function Suggestions(props: {
  readonly suggestions: readonly Suggestion[];
  readonly path: PathDraft;
  readonly moves: PickerMoves;
}): JSX.Element | null {
  if (props.suggestions.length === 0) {
    return null;
  }
  return (
    <ul className="file-picker__suggestions">
      {props.suggestions.map((suggestion) => (
        <li key={suggestion.name}>
          <SuggestionChoice
            label={shownName(suggestion.name)}
            path={props.path}
            onPress={() => {
              props.moves.typed(suggestion.text);
            }}
          />
        </li>
      ))}
    </ul>
  );
}

/** A folder that fits what is typed: a button that opens it, at once. */
function SuggestionChoice(props: {
  readonly label: string;
  readonly path: PathDraft;
  readonly onPress: () => void;
}): JSX.Element {
  return (
    <button
      type="button"
      className="file-picker__choice"
      onClick={() => {
        props.path.clear();
        props.onPress();
      }}
      {...actsAtOnceMark}
    >
      <bdi>{props.label}</bdi>
    </button>
  );
}

/** The state shown where the list would be (§3.4), nothing where the list is. */
function PickerShown(props: {
  readonly state: PickerState;
  readonly rows: PickerRows;
  readonly hosts: readonly PickerHost[];
  readonly moves: PickerMoves;
  readonly waitingSeconds: number | undefined;
}): JSX.Element {
  const { t } = useTranslation();
  const { state } = props;
  const told: PickerTold | undefined =
    state.view.kind === "folder"
      ? folderTold(t, { ...props, place: state.view.place })
      : levelTold(t, state, props.rows);
  const className =
    told?.isLacking === true
      ? "file-picker__shown file-picker__shown--lacking"
      : "file-picker__shown";
  return (
    <div className={className}>
      <StatusNote told={told} />
    </div>
  );
}

/**
 * A note in the list's place; isLacking where it says only what kind of file the folder lacks, said
 * smaller and in a muted yellow (D886).
 */
type PickerTold = StatusNoteTold & { readonly isLacking?: true };

/** What a folder's state needs to say. */
interface FolderAt {
  readonly state: PickerState;
  readonly place: PickerPlace;
  readonly rows: PickerRows;
  readonly hosts: readonly PickerHost[];
  readonly moves: PickerMoves;
  readonly waitingSeconds: number | undefined;
}

/** What is shown at a folder: read, being read, or why it can't be. */
function folderTold(t: TFunction, at: FolderAt): PickerTold | undefined {
  const folder = at.place.path;
  const { shown } = at.state;
  switch (shown?.kind) {
    case "asking":
      return askingTold(t, at);
    case "listed":
      return listedTold(t, at);
    case "gone":
      return { kind: "empty", text: t("filePicker.gone", { folder }) };
    case "notAllowed":
    case "failed":
    case "notOpened":
    case "notAnswering":
      return troubleTold(t, at, shown.kind);
    case undefined:
      return undefined;
  }
}

/** A folder being read: from one second on, how long a waking disk has taken (§3.4). */
function askingTold(t: TFunction, at: FolderAt): StatusNoteTold {
  const machine = at.place.hostName;
  const folder = at.place.path;
  const text =
    at.waitingSeconds === undefined
      ? t("filePicker.loading")
      : t("filePicker.waiting", { machine, folder, seconds: at.waitingSeconds });
  return { kind: "loading", text };
}

/**
 * A folder read: nothing over its rows, or, in the list's place and not as a row, that it is empty
 * or what kind of nothing it shows, with what the node can tell of a volume there (D884 §6); files
 * hidden until all are shown, which LeftOut offers, count as left out (D885 §4).
 */
function listedTold(t: TFunction, at: FolderAt): PickerTold | undefined {
  const { shown } = at.state;
  if (shown?.kind !== "listed" || at.rows.rows.length > 0) {
    return undefined;
  }
  const { listing } = shown;
  if (listing.volume?.isMountPoint === true && isTrulyEmpty(listing)) {
    return emptyMountTold(t, listing.volume.fileSystem);
  }
  const detail = listing.volume === undefined ? undefined : volumeWords(t, listing.volume);
  const told = nothingTold(t, listing, at);
  return detail === undefined ? told : { ...told, detail };
}

/** What a folder showing nothing says it holds: the kind it lacks, or that it is empty (D885 §4). */
function nothingTold(
  t: TFunction,
  listing: PickerListing,
  at: FolderAt,
): Extract<StatusNoteTold, { kind: "empty" }> & { readonly isLacking?: true } {
  const lacking = lackedKindWords(t, listing, at.rows);
  return lacking === undefined
    ? { kind: "empty", text: nothingWords(t, listing, at.place.path) }
    : { kind: "empty", text: lacking, isLacking: true };
}

/** Whether a folder holds nothing at all, nothing left out and nothing hidden. */
function isTrulyEmpty(listing: PickerListing): boolean {
  return (
    listing.unlistedFileCount === 0 &&
    listing.linkCount === 0 &&
    listing.unreadableNameCount === 0 &&
    listing.hiddenCount === 0
  );
}

/**
 * A mounted volume with nothing in it, a warning and not a plain empty note: in a container above
 * all, it most likely points to a volume mounted wrong (the owner, D884 §6). A notice of how things
 * stand, so told politely, in the warning's look.
 */
function emptyMountTold(t: TFunction, fileSystem: string | undefined): StatusNoteTold {
  const text =
    fileSystem === undefined
      ? t("filePicker.emptyMountBare")
      : t("filePicker.emptyMount", { fileSystem });
  return { kind: "problem", text, isFromBefore: true };
}

/**
 * What a folder that shows nothing lacks where all it holds is left out, hidden, not of the kind
 * asked for or filtered out until all are shown: no file of that kind (D885 §4), said of "this
 * folder" (D886); undefined where nothing is left out so.
 */
function lackedKindWords(
  t: TFunction,
  listing: PickerListing,
  rows: PickerRows,
): string | undefined {
  if (rows.hiddenFileCount === 0 && listing.unlistedFileCount === 0 && listing.hiddenCount === 0) {
    return undefined;
  }
  if (listing.filesAskedFor === "videos") {
    return t("filePicker.noVideos");
  }
  return listing.filesAskedFor === "none"
    ? t("filePicker.noSubfolders")
    : t("filePicker.noFitting");
}

/** A folder that shows nothing and leaves nothing out of a kind: empty, or only links or unreadable names. */
function nothingWords(t: TFunction, listing: PickerListing, folder: string): string {
  return listing.linkCount > 0 || listing.unreadableNameCount > 0
    ? t("filePicker.nothingShown", { folder })
    : t("filePicker.empty", { folder });
}

/** What the node can tell of a volume at a folder that shows nothing (D884 §6). */
function volumeWords(t: TFunction, volume: PickerVolume): string {
  if (volume.unmountedSource !== undefined) {
    return unmountedWords(t, volume.unmountedSource, volume.unmountedFileSystem);
  }
  if (!volume.isMountPoint) {
    return t("filePicker.notMounted");
  }
  return volume.fileSystem === undefined
    ? t("filePicker.mountedBare")
    : t("filePicker.mounted", { fileSystem: volume.fileSystem });
}

/** A volume the system's mount table names for a folder, not mounted there (D884 §6). */
function unmountedWords(t: TFunction, source: string, fileSystem: string | undefined): string {
  return fileSystem === undefined
    ? t("filePicker.unmountedBare", { source })
    : t("filePicker.unmounted", { source, fileSystem });
}

/** Why a folder can't be listed: read refused, failed, not opened, its machine not answering. */
function troubleTold(
  t: TFunction,
  at: FolderAt,
  kind: "notAllowed" | "failed" | "notOpened" | "notAnswering",
): StatusNoteTold {
  const machine = at.place.hostName;
  const folder = at.place.path;
  const onTryAgain = (): void => {
    at.moves.go(at.place);
  };
  switch (kind) {
    case "notAllowed": {
      const user = at.hosts.find((host) => host.name === machine)?.userId;
      const text =
        user === undefined
          ? t("filePicker.notAllowed", { folder })
          : t("filePicker.notAllowedAs", { folder, user, machine });
      return { kind: "problem", text, onTryAgain };
    }
    case "failed":
      return { kind: "problem", text: t("filePicker.failed", { machine, folder }), onTryAgain };
    case "notOpened":
      return {
        kind: "empty",
        text: t("filePicker.notOpened", { machine, folder }),
        detail: t("filePicker.notOpenedDetail", { machine }),
      };
    case "notAnswering":
      return {
        kind: "empty",
        text: t("filePicker.notAnswering", { machine }),
        detail: t("filePicker.notAnsweringDetail"),
      };
  }
}

/** What is shown at the machines or a machine's folders where there are none. */
function levelTold(t: TFunction, state: PickerState, rows: PickerRows): StatusNoteTold | undefined {
  if (rows.rows.length > 0) {
    return undefined;
  }
  return state.view.kind === "machines"
    ? { kind: "empty", text: t("filePicker.noMachine"), detail: t("filePicker.noMachineDetail") }
    : {
        kind: "empty",
        text: t("filePicker.noFolders", { machine: openHostName(state.view) ?? "" }),
      };
}

/** The list's name: the machines, or the folders in the place open. */
function listLabel(t: TFunction, state: PickerState): string {
  switch (state.view.kind) {
    case "machines":
      return t("filePicker.machines");
    case "roots":
      return t("filePicker.list", { place: state.view.hostName });
    case "folder":
      return t("filePicker.list", {
        place: placeText(state.view.place.hostName, state.view.place.path, isOneMachine(state)),
      });
  }
}

/** The rows of the level open. */
function PickerList(props: {
  readonly state: PickerState;
  readonly rows: PickerRows["rows"];
  readonly onPress: (row: PickerRow, event: MouseEvent) => void;
}): JSX.Element | null {
  const { t } = useTranslation();
  const { state, rows, onPress } = props;
  if (rows.length === 0) {
    return null;
  }
  const arrival = rows.find((row) => row.key === state.cameFrom) ?? rows[0];
  return (
    <ul className="file-picker__list" aria-label={listLabel(t, state)}>
      {rows.map((row) => (
        <li key={row.key}>
          <PickerRowButton
            row={row}
            isInert={isInert(state, row)}
            isArrival={row === arrival}
            onPress={(event) => {
              onPress(row, event);
            }}
          />
        </li>
      ))}
    </ul>
  );
}

/**
 * Whether a row presses to nothing: a file where a folder is wanted, there to say what the folder
 * holds; a file its user may not read (D884 §5). A folder its user may not enter is pressed as any,
 * and says so then (D885 §3).
 */
function isInert(state: PickerState, row: PickerRow): boolean {
  switch (row.kind) {
    case "machine":
    case "root":
    case "folder":
      return false;
    case "file":
      return row.isNotAllowed || !state.isFileWanted;
  }
}

/**
 * A row's name, its icon, and what it says beside its name: a machine not answering, a file that
 * can't be read or is marked. A folder says nothing there, even one that can't be opened: pressed,
 * it says why (D885 §3).
 */
function rowParts(
  t: TFunction,
  row: PickerRow,
): { readonly name: string; readonly icon: JSX.Element; readonly aside?: string } {
  switch (row.kind) {
    case "machine":
      return row.isAnswering
        ? { name: row.hostName, icon: <MachineIcon /> }
        : { name: row.hostName, icon: <MachineIcon />, aside: t("filePicker.notAnsweringRow") };
    case "root":
      return { name: row.place.path, icon: <FolderIcon /> };
    case "folder":
      return { name: row.key, icon: <FolderIcon /> };
    case "file":
      return fileParts(t, row);
  }
}

/** A file row's name, its icon, and that its user may not read it, or that it is marked. */
function fileParts(
  t: TFunction,
  row: Extract<PickerRow, { kind: "file" }>,
): ReturnType<typeof rowParts> {
  if (row.isNotAllowed) {
    return { name: row.name, icon: <VideoFileIcon />, aside: t("filePicker.notAllowedFileRow") };
  }
  return row.isMarked
    ? { name: row.name, icon: <VideoFileIcon />, aside: t("filePicker.marked") }
    : { name: row.name, icon: <VideoFileIcon /> };
}

/**
 * One row: a button that opens what it names, or marks the file. A file where a folder is wanted is
 * there to say what the folder holds, and presses to nothing, as a machine not answering does.
 */
function PickerRowButton(props: {
  readonly row: PickerRow;
  readonly isInert: boolean;
  readonly isArrival: boolean;
  readonly onPress: (event: MouseEvent) => void;
}): JSX.Element {
  const { t } = useTranslation();
  const { row } = props;
  const parts = rowParts(t, row);
  const name = shownName(parts.name);
  const isClosed = props.isInert || (row.kind === "machine" && !row.isAnswering);
  return (
    <button
      type="button"
      className={`file-picker__row file-picker__row--${row.kind}`}
      data-row-key={row.key}
      aria-label={parts.aside === undefined ? name : `${name}, ${parts.aside}`}
      aria-pressed={row.kind === "file" ? row.isMarked : undefined}
      aria-disabled={isClosed ? true : undefined}
      onClick={(event) => {
        if (!isClosed) {
          props.onPress(event);
        }
      }}
      {...actsAtOnceMark}
      {...(props.isArrival ? arrivalMark : {})}
    >
      <span className="file-picker__icon" aria-hidden="true">
        {parts.icon}
      </span>
      <bdi className="file-picker__name">{name}</bdi>
      {parts.aside === undefined ? null : (
        <span className="file-picker__aside" aria-hidden="true">
          {parts.aside}
        </span>
      )}
    </button>
  );
}

/** A count's words: none for none, the one's sentence for one, else the many's. */
function countedWords(
  t: TFunction,
  count: number,
  keys: { readonly one: string; readonly many: string },
): string | undefined {
  if (count === 0) {
    return undefined;
  }
  return count === 1 ? t(keys.one) : t(keys.many, { count });
}

/**
 * What the list leaves out, each counted: links, names that can't be read, files of another type;
 * and over rows, a volume the mount table names that isn't mounted (D884 §6). Never what is hidden:
 * a hidden entry isn't the person's to see (D882).
 */
function LeftOut(props: {
  readonly state: PickerState;
  readonly rows: PickerRows;
  readonly onShowAll: () => void;
}): JSX.Element | null {
  const { t } = useTranslation();
  const listing: PickerListing | undefined =
    props.state.shown?.kind === "listed" ? props.state.shown.listing : undefined;
  if (listing === undefined) {
    return null;
  }
  const lines = [
    countedWords(t, listing.linkCount, { one: "filePicker.linkedOne", many: "filePicker.linked" }),
    countedWords(t, listing.unreadableNameCount, {
      one: "filePicker.unreadableOne",
      many: "filePicker.unreadable",
    }),
    listing.isFilesCut ? t("filePicker.filesCut") : undefined,
    unmountedOverRows(t, listing, props.rows),
  ].filter((line) => line !== undefined);
  const hidden = countedWords(t, props.rows.hiddenFileCount, {
    one: "filePicker.hiddenFilesOne",
    many: "filePicker.hiddenFiles",
  });
  if (lines.length === 0 && hidden === undefined) {
    return null;
  }
  return (
    <div className="file-picker__left-out">
      {lines.map((line) => (
        <p key={line}>{line}</p>
      ))}
      {hidden === undefined ? null : (
        <p>
          {hidden}{" "}
          <button type="button" className="file-picker__show-all" onClick={props.onShowAll}>
            {t("filePicker.showAll")}
          </button>
        </p>
      )}
    </div>
  );
}

/** Over a folder's rows, a volume its mount table names that isn't mounted (D884 §6). */
function unmountedOverRows(
  t: TFunction,
  listing: PickerListing,
  rows: PickerRows,
): string | undefined {
  const source = listing.volume?.unmountedSource;
  return source === undefined || rows.rows.length === 0
    ? undefined
    : unmountedWords(t, source, listing.volume?.unmountedFileSystem);
}

/**
 * The one main button, drawn disabled where there is no place to use or the field is blank (D883),
 * then Cancel: Use next to the path field, Cancel to its right (D885 §2). It says
 * "Use" beside the path field, the place it uses written there; at a phone's foot, away from it,
 * "Use this path". Both words are drawn and the width shows one, so its name is what it shows.
 */
function PickerButtons(props: {
  readonly state: PickerState;
  readonly wants: PickerWants;
  /** The path field: emptied by hand, it names no place, so there is none to use (D883 §3). */
  readonly path: PathDraft;
  /** The page's evidence on the folder open: the main button's look follows it (file-picker.md §3.1). */
  readonly evidence: EvidenceShown;
  readonly onUse: (place: PickerPlace) => void;
  readonly onCancel: () => void;
}): JSX.Element {
  const { t } = useTranslation();
  const { path } = props;
  const isFieldBlank = path.text.trim() === "";
  const choice =
    isFieldBlank || path.isOpening ? undefined : pickerChoice(props.state, props.wants);
  // A typed path not yet opened is opened first, and used once it is (D884 §4).
  const isUsable = path.toOpen !== undefined || choice !== undefined;
  // The evidence is the open folder's: a typed path, not yet opened, has none yet.
  const confidence = path.toOpen === undefined ? confidenceOf(props.evidence) : "checking";
  return (
    <div className="file-picker__buttons">
      {confidence === "refused" ? (
        <p className="file-picker__cannot">{t("filePicker.cannotUse")}</p>
      ) : (
        <UseButton
          isMain={confidence === "good" || confidence === "none"}
          isUsable={isUsable}
          onUse={() => {
            if (path.toOpen !== undefined) {
              path.openToUse();
            } else if (choice !== undefined) {
              props.onUse(choice);
            }
          }}
        />
      )}
      <button
        type="button"
        className="file-picker__cancel"
        onClick={props.onCancel}
        {...actsAtOnceMark}
      >
        {t("filePicker.cancel")}
      </button>
    </div>
  );
}

/**
 * Use: coral where the evidence is good or none was asked, plain and working where it is unsure,
 * doubtful or still checking (file-picker.md §3.1).
 */
function UseButton(props: {
  readonly isMain: boolean;
  readonly isUsable: boolean;
  readonly onUse: () => void;
}): JSX.Element {
  const { t } = useTranslation();
  return (
    <button
      type="button"
      className={props.isMain ? "main file-picker__use" : "file-picker__use"}
      disabled={!props.isUsable}
      onClick={props.onUse}
      // Pressed, it opens what is typed itself: the field's leaving must not open it first.
      {...actsAtOnceMark}
    >
      <span className="file-picker__use-wide">{t("filePicker.use")}</span>
      <span className="file-picker__use-narrow">{t("filePicker.useThisPath")}</span>
    </button>
  );
}
