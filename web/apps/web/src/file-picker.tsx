// SPDX-License-Identifier: MPL-2.0

/**
 * The file picker (file-picker.md §3): a large dialog that walks a media machine's folders and gives
 * the page one place, a folder or a file. The list is the picker's body; ‹ alone goes up; the path
 * field opens a typed path; one button uses what is open or marked. Every behaviour is its hooks'
 * (file-picker-hooks.ts); this draws them.
 */

import "./file-picker.css";
import "./file-picker-words.ts";

import type { TFunction } from "i18next";
import type { JSX, MouseEvent, ReactNode, RefObject } from "react";
import { useTranslation } from "react-i18next";

import { ActionRowFrame } from "./action-row.tsx";
import { BusyGroup } from "./busy-group.tsx";
import { actsAtOnceMark } from "./file-picker-focus.ts";
import {
  useFilePicker,
  type FilePickerProps,
  type PickerRow,
  type PickerWants,
} from "./file-picker-hooks.ts";
import type { PathDraft, PickerMoves, Suggestion } from "./file-picker-model.ts";
import { middleShortened, placeText, shownName, type PickerPlace } from "./file-picker-path.ts";
import {
  canGoUp,
  openHostName,
  pickerChoice,
  type PickerHost,
  type PickerListing,
  type PickerRows,
  type PickerState,
} from "./file-picker-state.ts";
import { arrivalMark } from "./focus-navigation.ts";
import { IconButton } from "./icon-button.tsx";
import { FolderIcon, MachineIcon, RowArrowIcon, VideoFileIcon } from "./icons.tsx";
import { ModalDialog } from "./modal-dialog.tsx";
import { StatusNote, type StatusNoteTold } from "./status-note.tsx";

export type { FilePickerProps, PickerWants } from "./file-picker-hooks.ts";

/** The main button's most characters before its words are shortened in the middle. */
const useLabelMost = 40;

/** The file picker. */
export function FilePicker(props: FilePickerProps): JSX.Element {
  const { rootRef, pathRef, ...picker } = useFilePicker(props);
  const { state, moves, path } = picker;
  return (
    <ModalDialog
      label={props.label}
      heading={props.label}
      isLarge
      shouldFocusFirstField={false}
      onClose={picker.close}
      onBack={picker.isBackHeld}
    >
      <div className="file-picker" ref={rootRef}>
        <BusyGroup isBusy={picker.isBusy}>
          <div className="file-picker__grid">
            <PickerHead
              state={state}
              path={path}
              pathRef={pathRef}
              moves={moves}
              isBusy={picker.isBusy}
            />
            <Suggestions suggestions={picker.suggestions} path={path} moves={moves} />
            <PickerNoteShown state={state} path={path} moves={moves} />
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
            <PickerButtons
              state={state}
              wants={props.wants}
              useLabel={props.useLabel}
              onUse={picker.use}
              onCancel={picker.close}
              refusal={props.refusal}
            />
          </div>
        </BusyGroup>
        <output className="file-picker__told" aria-live="polite">
          {picker.told}
        </output>
      </div>
    </ModalDialog>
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
          <NoteChoice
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

/** A choice a note or a suggestion offers: a button that acts at once. */
function NoteChoice(props: {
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

/** A note's frame: its sentence, then its choices; said politely as it appears. */
function NoteFrame(props: {
  readonly text: string;
  readonly detail?: string;
  readonly children?: ReactNode;
}): JSX.Element {
  return (
    <output className="file-picker__note">
      <span className="file-picker__sentence">
        <bdi>{props.text}</bdi>
      </span>
      {props.detail === undefined ? null : (
        <span className="file-picker__detail">{props.detail}</span>
      )}
      {props.children === undefined ? null : (
        <span className="file-picker__choices">{props.children}</span>
      )}
    </output>
  );
}

/** The sentence over the list after a typed path, and its choices (§3.3). */
function PickerNoteShown(props: {
  readonly state: PickerState;
  readonly path: PathDraft;
  readonly moves: PickerMoves;
}): JSX.Element | null {
  const { t } = useTranslation();
  const { state, path, moves } = props;
  const { note } = state;
  if (note === undefined) {
    return null;
  }
  if (note.kind === "typed") {
    return <TypedNote reading={note.reading} state={state} path={path} moves={moves} />;
  }
  const { similar } = note;
  return (
    <NoteFrame text={t("filePicker.missing", { name: shownName(note.name), folder: note.in.path })}>
      {similar === undefined ? undefined : (
        <NoteChoice
          label={t("filePicker.similar", { name: shownName(similar) })}
          path={path}
          onPress={() => {
            moves.typed(
              placeText(
                note.in.hostName,
                `${note.in.path.replace(/\/$/u, "")}/${similar}`,
                isOneMachine(state),
              ),
            );
          }}
        />
      )}
    </NoteFrame>
  );
}

/** The note's reading of a typed path. */
type TypedReading = Extract<NonNullable<PickerState["note"]>, { kind: "typed" }>["reading"];

/** A typed path refused. */
type PathRefusal = Extract<TypedReading, { kind: "refused" }>["refusal"];

/** The parts a note's choices need. */
interface NoteParts {
  readonly state: PickerState;
  readonly path: PathDraft;
  readonly moves: PickerMoves;
}

/** Places a note offers, each a choice opening it. */
function PlaceChoices(props: NoteParts & { readonly places: readonly PickerPlace[] }): JSX.Element {
  const { t } = useTranslation();
  return (
    <>
      {props.places.map((place) => {
        const words = placeText(place.hostName, place.path, isOneMachine(props.state));
        return (
          <NoteChoice
            key={words}
            label={t("filePicker.open", { place: words })}
            path={props.path}
            onPress={() => {
              props.moves.go(place);
            }}
          />
        );
      })}
    </>
  );
}

/** Machines a note offers, each a choice opening it. */
function MachineChoices(props: NoteParts & { readonly names: readonly string[] }): JSX.Element {
  return (
    <>
      {props.names.map((name) => (
        <NoteChoice
          key={name}
          label={name}
          path={props.path}
          onPress={() => {
            props.moves.openMachine(name);
          }}
        />
      ))}
    </>
  );
}

/** What a typed path answered that opens nothing: an offer, a question, a refusal. */
function TypedNote(props: NoteParts & { readonly reading: TypedReading }): JSX.Element {
  const { t } = useTranslation();
  const { reading } = props;
  switch (reading.kind) {
    case "offer": {
      const { hostName, path } = reading.place;
      return (
        <NoteFrame text={t("filePicker.offer", { machine: hostName, path })}>
          <PlaceChoices {...props} places={[reading.place]} />
        </NoteFrame>
      );
    }
    case "which":
      return (
        <NoteFrame text={t("filePicker.which", { path: reading.places[0]?.path ?? "" })}>
          <PlaceChoices {...props} places={reading.places} />
        </NoteFrame>
      );
    case "refused":
      return <RefusalNote {...props} refusal={reading.refusal} />;
  }
}

/** The folders some machines give, as places. */
function givenPlaces(
  gives: readonly { readonly hostName: string; readonly roots: readonly string[] }[],
): PickerPlace[] {
  return gives.flatMap((host) =>
    host.roots.map((root) => ({ hostName: host.hostName, path: root })),
  );
}

/** A refusal's sentence and its way on (§3.3). */
function RefusalNote(props: NoteParts & { readonly refusal: PathRefusal }): JSX.Element {
  const { t } = useTranslation();
  const { refusal } = props;
  switch (refusal.kind) {
    case "needsSlash":
      return (
        <NoteFrame
          text={
            refusal.hostName === undefined
              ? t("filePicker.needsSlashBare")
              : t("filePicker.needsSlash", { machine: refusal.hostName })
          }
        />
      );
    case "unknownMachine":
    case "notAnswering":
      return <MachineRefusal {...props} refusal={refusal} />;
    case "otherComputer":
      return (
        <NoteFrame text={t("filePicker.otherComputer")} detail={t("filePicker.gives")}>
          <PlaceChoices {...props} places={givenPlaces(refusal.gives)} />
        </NoteFrame>
      );
    case "outside":
      return (
        <NoteFrame
          text={t("filePicker.outside", { path: refusal.path })}
          detail={`${t("filePicker.inContainer")} ${t("filePicker.gives")}`}
        >
          <PlaceChoices {...props} places={givenPlaces(refusal.gives)} />
        </NoteFrame>
      );
  }
}

/** A typed machine that isn't here, or isn't answering, and the machines that are. */
function MachineRefusal(
  props: NoteParts & {
    readonly refusal: Extract<PathRefusal, { kind: "unknownMachine" | "notAnswering" }>;
  },
): JSX.Element {
  const { t } = useTranslation();
  const { refusal } = props;
  const text =
    refusal.kind === "unknownMachine"
      ? t("filePicker.unknownMachine", { name: refusal.name })
      : t("filePicker.machineNotAnswering", { machine: refusal.hostName });
  const names =
    refusal.kind === "notAnswering"
      ? refusal.hostNames.filter((name) => name !== refusal.hostName)
      : refusal.hostNames;
  return (
    <NoteFrame text={text} detail={t("filePicker.machinesThere")}>
      <MachineChoices {...props} names={names} />
    </NoteFrame>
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
  const told =
    state.view.kind === "folder"
      ? folderTold(t, { ...props, place: state.view.place })
      : levelTold(t, state, props.rows);
  return (
    <div className="file-picker__shown">
      <StatusNote told={told} />
    </div>
  );
}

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
function folderTold(t: TFunction, at: FolderAt): StatusNoteTold | undefined {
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
 * A folder read: nothing over its rows, or that it has nothing to show; never where files are only
 * hidden until all are shown, which LeftOut offers.
 */
function listedTold(t: TFunction, at: FolderAt): StatusNoteTold | undefined {
  if (at.rows.rows.length > 0 || at.rows.hiddenFileCount > 0) {
    return undefined;
  }
  const folder = at.place.path;
  return {
    kind: "empty",
    text: t("filePicker.empty", { folder }),
    detail: t("filePicker.emptyDetail"),
  };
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
            isInert={row.kind === "file" && !state.isFileWanted}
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

/** A row's name, its icon, and what it says beside its name. */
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
      return row.problem === undefined
        ? { name: row.place.path, icon: <FolderIcon /> }
        : { name: row.place.path, icon: <FolderIcon />, aside: t("filePicker.cantOpenRow") };
    case "folder":
      return { name: row.key, icon: <FolderIcon /> };
    case "file":
      return row.isMarked
        ? { name: row.name, icon: <VideoFileIcon />, aside: t("filePicker.marked") }
        : { name: row.name, icon: <VideoFileIcon /> };
  }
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
 * What the list leaves out, each counted: links, names that can't be read, files of another type.
 * Never what is hidden: a hidden entry isn't the person's to see (D882).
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

/** Cancel, and the one main button where there is a place to use; the page's refusal above them. */
function PickerButtons(props: {
  readonly state: PickerState;
  readonly wants: PickerWants;
  readonly useLabel: (folder: string) => string;
  readonly onUse: (place: PickerPlace) => void;
  readonly onCancel: () => void;
  readonly refusal: string | undefined;
}): JSX.Element {
  const { t } = useTranslation();
  const { state } = props;
  const choice = pickerChoice(state, props.wants === "folder" ? "folder" : props.wants);
  const words =
    choice === undefined
      ? ""
      : shownName(placeText(choice.hostName, choice.path, isOneMachine(state)));
  return (
    <div className="file-picker__buttons">
      {props.refusal === undefined ? null : (
        <p className="file-picker__refusal" role="alert">
          {props.refusal}
        </p>
      )}
      <ActionRowFrame>
        <button
          type="button"
          className="file-picker__cancel"
          onClick={props.onCancel}
          {...actsAtOnceMark}
        >
          {t("filePicker.cancel")}
        </button>
        {choice === undefined ? null : (
          <button
            type="button"
            className="main file-picker__use"
            aria-label={props.useLabel(words)}
            onClick={() => {
              props.onUse(choice);
            }}
          >
            {props.useLabel(middleShortened(words, useLabelMost))}
          </button>
        )}
      </ActionRowFrame>
    </div>
  );
}
