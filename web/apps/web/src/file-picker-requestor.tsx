// SPDX-License-Identifier: MPL-2.0

/**
 * The file picker's requestor (file-picker.md §3.3, D883): what a typed path answered that opens
 * nothing, said in a small dialog over the picker. Its sentence is its heading, its detail under it;
 * its ways on are buttons beside OK, each opening its place; OK, Escape and Back put the last valid
 * path back in the path field, which so only ever holds one, or nothing.
 */

import "./file-picker-words.ts";

import type { JSX, ReactNode } from "react";
import { useTranslation } from "react-i18next";

import type { PathDraft, PickerMoves } from "./file-picker-model.ts";
import { placeText, shownName, type PickerPlace } from "./file-picker-path.ts";
import type { PickerState } from "./file-picker-state.ts";
import { arrivalMark } from "./focus-navigation.ts";
import { ModalDialog } from "./modal-dialog.tsx";

/** The parts a requestor and its choices need. */
interface RequestorParts {
  readonly state: PickerState;
  readonly path: PathDraft;
  readonly moves: PickerMoves;
  /** OK, Escape or Back: the note goes, and the path field shows where the picker is. */
  readonly onOk: () => void;
}

/** The note's reading of a typed path. */
type TypedReading = Extract<NonNullable<PickerState["note"]>, { kind: "typed" }>["reading"];

/** A typed path refused. */
type PathRefusal = Extract<TypedReading, { kind: "refused" }>["refusal"];

/** Whether the picker writes places without their machine: there is one machine. */
function isOneMachine(state: PickerState): boolean {
  return state.hosts.length === 1;
}

/** The requestor for the picker's note, where it has one. */
export function PickerRequestor(props: RequestorParts): JSX.Element | null {
  const { t } = useTranslation();
  const { state, path, moves } = props;
  const { note } = state;
  if (note === undefined) {
    return null;
  }
  if (note.kind === "typed") {
    return <TypedRequestor {...props} reading={note.reading} />;
  }
  const { similar } = note;
  return (
    <Requestor
      {...props}
      text={t("filePicker.missing", { name: shownName(note.name), folder: note.in.path })}
    >
      {similar === undefined ? undefined : (
        <RequestorChoice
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
    </Requestor>
  );
}

/** The dialog: its sentence the heading, its detail under it, its choices, then OK, focused. */
function Requestor(
  props: RequestorParts & {
    readonly text: string;
    readonly detail?: string;
    readonly children?: ReactNode;
  },
): JSX.Element {
  const { t } = useTranslation();
  return (
    <ModalDialog
      role="alertdialog"
      label={props.text}
      heading={props.text}
      onClose={props.onOk}
      footer={
        <>
          {props.children}
          <button
            type="button"
            className="main file-picker__ok"
            onClick={props.onOk}
            {...arrivalMark}
          >
            {t("filePicker.ok")}
          </button>
        </>
      }
    >
      {props.detail === undefined ? null : <p className="file-picker__detail">{props.detail}</p>}
    </ModalDialog>
  );
}

/** A way on the requestor offers: a button opening its place, the note going with it. */
function RequestorChoice(props: {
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
    >
      <bdi>{props.label}</bdi>
    </button>
  );
}

/** Places a requestor offers, each a choice opening it. */
function PlaceChoices(
  props: RequestorParts & { readonly places: readonly PickerPlace[] },
): JSX.Element {
  const { t } = useTranslation();
  return (
    <>
      {props.places.map((place) => {
        const words = placeText(place.hostName, place.path, isOneMachine(props.state));
        return (
          <RequestorChoice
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

/** Machines a requestor offers, each a choice opening it. */
function MachineChoices(
  props: RequestorParts & { readonly names: readonly string[] },
): JSX.Element {
  return (
    <>
      {props.names.map((name) => (
        <RequestorChoice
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
function TypedRequestor(props: RequestorParts & { readonly reading: TypedReading }): JSX.Element {
  const { t } = useTranslation();
  const { reading } = props;
  switch (reading.kind) {
    case "offer": {
      const { hostName, path } = reading.place;
      return (
        <Requestor {...props} text={t("filePicker.offer", { machine: hostName, path })}>
          <PlaceChoices {...props} places={[reading.place]} />
        </Requestor>
      );
    }
    case "which":
      return (
        <Requestor {...props} text={t("filePicker.which", { path: reading.places[0]?.path ?? "" })}>
          <PlaceChoices {...props} places={reading.places} />
        </Requestor>
      );
    case "refused":
      return <RefusalRequestor {...props} refusal={reading.refusal} />;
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

/** A refusal's sentence and its ways on (§3.3). */
function RefusalRequestor(props: RequestorParts & { readonly refusal: PathRefusal }): JSX.Element {
  const { t } = useTranslation();
  const { refusal } = props;
  switch (refusal.kind) {
    case "needsSlash":
      return (
        <Requestor
          {...props}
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
        <Requestor {...props} text={t("filePicker.otherComputer")} detail={t("filePicker.gives")}>
          <PlaceChoices {...props} places={givenPlaces(refusal.gives)} />
        </Requestor>
      );
    case "outside":
      return (
        <Requestor
          {...props}
          text={t("filePicker.outside", { path: refusal.path })}
          detail={`${t("filePicker.inContainer")} ${t("filePicker.gives")}`}
        >
          <PlaceChoices {...props} places={givenPlaces(refusal.gives)} />
        </Requestor>
      );
  }
}

/** A typed machine that isn't here, or isn't answering, and the machines that are. */
function MachineRefusal(
  props: RequestorParts & {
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
    <Requestor {...props} text={text} detail={t("filePicker.machinesThere")}>
      <MachineChoices {...props} names={names} />
    </Requestor>
  );
}
