// SPDX-License-Identifier: MPL-2.0

import "./libraries-words.ts";
import "./file-picker-words.ts";

import { useState, type JSX, type ReactNode } from "react";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";

import { ChangeConfirm } from "./change-confirm.tsx";
import { FilePickerOpener } from "./file-picker-opener.tsx";
import { placeText } from "./file-picker-path.ts";
import { usePickerHosts } from "./file-picker-hosts.ts";
import type { PickerHost } from "./file-picker-state.ts";
import { isAtOrInside } from "./folder-nesting.ts";
import { libraryFileKinds } from "./library-file-kinds.ts";
import type { Place } from "./node-folders.ts";
import { LibraryOffer } from "./library-offer.tsx";
import {
  blankLibrary,
  boundedHours,
  libraryToCreate,
  libraryWords,
  type NewLibrary,
} from "./library-draft.ts";
import { submitWith } from "./form-row.tsx";
import { useFormFields, type FieldMark } from "./form-fields.ts";
import { failedFields, fieldProblemText, isRefusedAt } from "./problem.ts";
import { useLibraryCreate, useNewLibraryHours } from "./library-create.ts";
import type { Setting } from "./setting-values.ts";
import { useReadLibrariesAgain } from "./libraries-reached.ts";
import { useServices } from "./services.ts";
import { UpTrail } from "./up-trail.tsx";
import { adminLibrariesCrumb } from "./upward.ts";
import { Loaded } from "./loaded.tsx";
import { onlyMachineName, useNodesRead, type LibraryNode } from "./nodes-read.ts";
import type { Resource } from "./resource.ts";
import { StatusNote } from "./status-note.tsx";
import { HoursStepper } from "./hours-stepper.tsx";

/**
 * The hours between checks a new library starts with: the server's newLibraryDefaultScanEveryHours,
 * so the form holds no default of its own (D200).
 */
export function checkEveryHoursToStart(settings: readonly Setting[]): number {
  const value = settings.find(
    (setting) => setting.key === "newLibraryDefaultScanEveryHours",
  )?.value;
  if (typeof value !== "number") {
    throw new Error("the server did not say newLibraryDefaultScanEveryHours");
  }
  return value;
}

/**
 * The draft with its hours between checks, which it always holds, whatever it notices changes by:
 * those given, or hoursToStart, within their bounds (D541 §1).
 */
export function withHours(draft: NewLibrary, hoursToStart: number): NewLibrary {
  const hours = draft.checkEveryHours ?? hoursToStart;
  return { ...draft, checkEveryHours: boundedHours(hours, 1) };
}

/**
 * The draft with how changes are noticed chosen. Its hours are kept whatever is chosen, and used
 * only for an interval (D541 §1).
 */
export function withChangeDetection(
  draft: NewLibrary,
  changeDetection: NewLibrary["changeDetection"],
  hoursToStart: number,
): NewLibrary {
  return { ...withHours(draft, hoursToStart), changeDetection };
}

/** Whether the draft has a folder to read: the server refuses a library without one. */
export function hasARoot(draft: NewLibrary): boolean {
  return (draft.folders ?? []).length > 0;
}

/**
 * The folder chosen that place is, or is inside, on its machine, so place is not added; none when it
 * is added. A folder above some chosen is added: the server leaves out those inside it (D671 §1).
 */
export function chosenCovering(folders: readonly Place[], place: Place): Place | undefined {
  return folders.find(
    (folder) => folder.nodeName === place.nodeName && isAtOrInside(place.path, folder.path),
  );
}

/**
 * Where the library's folders are (D359, file-picker.md §7): the folders chosen, each a row naming
 * its machine among several, with a button removing it, and Add a folder…, which opens the file
 * picker over every media machine. A library reads folders of any of them. With no machine
 * connected, starting one is said instead.
 */
function WhereItIs(props: {
  readonly folders: readonly Place[];
  readonly nodes: readonly LibraryNode[];
  readonly onFoldersChange: (folders: Place[]) => void;
  readonly markOf: MarkOf;
}): JSX.Element {
  const { t } = useTranslation();
  const { folders, onFoldersChange } = props;
  // Its videos too: a person knows a folder by them, though only a folder is chosen (D884 §7).
  const hosts = usePickerHosts(props.nodes, {
    isListingFiles: true,
    fileKinds: libraryFileKinds,
  });
  return (
    <fieldset>
      <legend>{t("libraries.roots")}</legend>
      <p>{t("libraries.rootsHelp")}</p>
      <ChosenFolders
        folders={folders}
        isOneMachine={onlyMachineName(props.nodes) !== undefined}
        mark={props.markOf("body.folders")}
        onRemove={(index) => {
          onFoldersChange(folders.filter((_, at) => at !== index));
        }}
      />
      {props.nodes.some((node) => node.isConnected) ? (
        <p>
          <AddFolder
            hosts={hosts}
            folders={folders}
            onAdd={(folder) => {
              onFoldersChange([...folders, folder]);
            }}
          />
        </p>
      ) : (
        <p>{t("libraries.noNodes")}</p>
      )}
    </fieldset>
  );
}

/**
 * The folders chosen, each written as it is typed (file-picker.md §8) with a button removing it. The
 * folders' mark while a refusal of them shows is on each button, as a list cannot carry one.
 */
function ChosenFolders(props: {
  readonly folders: readonly Place[];
  readonly isOneMachine: boolean;
  readonly mark: FieldMark;
  readonly onRemove: (index: number) => void;
}): JSX.Element | null {
  const { t } = useTranslation();
  if (props.folders.length === 0) {
    return null;
  }
  return (
    <ul className="create-library__folders">
      {props.folders.map((folder, index) => {
        const place = placeText(folder.nodeName, folder.path, props.isOneMachine);
        return (
          <li key={`${folder.nodeName}:${folder.path}`} className="create-library__folder">
            <code>{place}</code>{" "}
            <button
              type="button"
              {...props.mark}
              aria-label={t("libraries.removeFolderOf", { place })}
              onClick={() => {
                props.onRemove(index);
              }}
            >
              {t("libraries.removeFolder")}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/**
 * Add a folder…: the file picker over every media machine, which adds the folder used and closes. A
 * folder already chosen, or inside one chosen, is not added: the picker says so and stays open.
 */
function AddFolder(props: {
  readonly hosts: readonly PickerHost[];
  readonly folders: readonly Place[];
  readonly onAdd: (folder: Place) => void;
}): JSX.Element {
  const { t } = useTranslation();
  const [refusal, setRefusal] = useState<string | undefined>(undefined);
  return (
    <FilePickerOpener
      opener={t("libraries.addRoot")}
      label={t("libraries.browseInsideHeading")}
      hosts={props.hosts}
      wants="folder"
      refusal={refusal}
      onUse={(place, close) => {
        const folder = { nodeName: place.hostName, path: place.path };
        const covering = chosenCovering(props.folders, folder);
        if (covering === undefined) {
          setRefusal(undefined);
          props.onAdd(folder);
          close();
        } else {
          setRefusal(
            covering.path === folder.path
              ? t("libraries.folderChosen", { path: folder.path })
              : t("libraries.folderInsideChosen", { path: folder.path, covering: covering.path }),
          );
        }
      }}
      onClosed={() => {
        setRefusal(undefined);
      }}
    />
  );
}

/**
 * What to tell of a library refused: a machine not connected, by its name, as nothing was made; else
 * the fields refused.
 */
function createProblemText(t: TFunction, cause: unknown, folders: readonly Place[]): string {
  const away = folders.find((_, index) =>
    isRefusedAt(cause, `body.folders[${String(index)}].nodeName`),
  );
  return away === undefined
    ? fieldProblemText(t, cause, libraryWords(t))
    : t("libraries.machineNotConnected", { name: away.nodeName });
}

/** One question with its answers, as radio buttons, each saying what it means (D184). */
function Question<T extends string>(props: {
  readonly legend: string;
  readonly name: string;
  readonly value: T;
  readonly choices: readonly (readonly [T, string])[];
  readonly onChange: (value: T) => void;
}): JSX.Element {
  return (
    <fieldset>
      <legend>{props.legend}</legend>
      {props.choices.map(([value, label]) => (
        <label key={value}>
          <input
            type="radio"
            name={props.name}
            value={value}
            checked={props.value === value}
            onChange={() => {
              props.onChange(value);
            }}
          />
          {label}
        </label>
      ))}
    </fieldset>
  );
}

/** Changes one answer of a draft. */
type SetAnswer = <K extends keyof NewLibrary>(key: K, value: NewLibrary[K]) => void;

/** The mark of a field by where the server locates it ("body.name"), while a refusal of it shows. */
type MarkOf = (field: string) => FieldMark;

/** The library's name and what it holds. */
function WhatItHolds(props: {
  readonly draft: NewLibrary;
  readonly setAnswer: SetAnswer;
  readonly markOf: MarkOf;
}): JSX.Element {
  const { t } = useTranslation();
  const { draft, setAnswer } = props;
  return (
    <>
      <label>
        {t("libraries.name")}
        <input
          required
          value={draft.name}
          {...props.markOf("body.name")}
          onChange={(event) => {
            setAnswer("name", event.target.value);
          }}
        />
      </label>
      <Question
        legend={t("libraries.kind")}
        name="kind"
        value={draft.kind}
        onChange={(value) => {
          setAnswer("kind", value);
        }}
        choices={[
          ["film", t("libraries.kindMovies")],
          ["series", t("libraries.kindShows")],
          ["other", t("libraries.kindOther")],
        ]}
      />
    </>
  );
}

/** Where the library's information comes from: a choice for films and series, a note for others. */
function MetadataQuestion(props: {
  readonly draft: NewLibrary;
  readonly setAnswer: SetAnswer;
}): JSX.Element {
  const { t } = useTranslation();
  const { draft, setAnswer } = props;
  return draft.kind === "other" ? (
    <p>{t("libraries.sourceOther")}</p>
  ) : (
    <Question
      legend={t("libraries.metadataSource")}
      name="source"
      value={draft.metadataSource ?? "nfoThenTmdb"}
      onChange={(value) => {
        setAnswer("metadataSource", value);
      }}
      choices={[
        ["nfoThenTmdb", t("libraries.sourceNfoThenTmdb")],
        ["tmdb", t("libraries.sourceTmdb")],
        ["nfo", t("libraries.sourceNfo")],
      ]}
    />
  );
}

/** How changes in the folders are noticed, and, on an interval, how often (D184). */
function ScanningQuestions(props: {
  readonly draft: NewLibrary;
  readonly checkEveryHoursToStart: number;
  readonly setAnswer: SetAnswer;
  readonly onDraftChange: (draft: NewLibrary) => void;
}): JSX.Element {
  const { t } = useTranslation();
  const { draft } = props;
  return (
    <>
      <Question
        legend={t("libraries.changeDetection")}
        name="changes"
        value={draft.changeDetection}
        onChange={(value) => {
          props.onDraftChange(withChangeDetection(draft, value, props.checkEveryHoursToStart));
        }}
        choices={[
          ["watch", t("libraries.changesWatch")],
          ["interval", t("libraries.changesInterval")],
          ["manual", t("libraries.changesManual")],
        ]}
      />
      {draft.changeDetection === "interval" ? (
        <HoursStepper
          hours={withHours(draft, props.checkEveryHoursToStart).checkEveryHours ?? 1}
          onChange={(hours) => {
            props.setAnswer("checkEveryHours", hours);
          }}
        />
      ) : null}
    </>
  );
}

/** One group of the form under its heading (ui-audit-2026-11-04.md §3, Create a library). */
function FormGroup(props: {
  readonly id: string;
  readonly heading: string;
  readonly children: ReactNode;
}): JSX.Element {
  return (
    <section className="create-library__group" aria-labelledby={props.id}>
      <h2 id={props.id}>{props.heading}</h2>
      {props.children}
    </section>
  );
}

/** Whether the server may write beside the media: read-only unless granted. */
function WritableChoice(props: {
  readonly draft: NewLibrary;
  readonly setAnswer: SetAnswer;
}): JSX.Element {
  const { t } = useTranslation();
  return (
    <>
      <label>
        <input
          type="checkbox"
          checked={props.draft.isWritable}
          onChange={(event) => {
            props.setAnswer("isWritable", event.target.checked);
          }}
        />
        {t("libraries.writable")}
      </label>
      <p>{t("libraries.writableHelp")}</p>
    </>
  );
}

/**
 * Creating a library asks three things, each stating its effect (D184): sources, changes, writing;
 * grouped as what it is, its source and its scanning, with Create and scan after the last, so Down
 * from the last field reaches it (ui-audit-2026-11-04.md §3, Create a library).
 */
export function CreateLibraryForm(props: {
  readonly draft: NewLibrary;
  readonly nodes: readonly LibraryNode[];
  /** The server's newLibraryDefaultScanEveryHours, which an interval starts at. */
  readonly checkEveryHoursToStart: number;
  readonly problem: string;
  /** What the last creating failed with, which marks the fields it is about. */
  readonly failure?: unknown;
  /** Whether the library is being created, which its button waits for. */
  readonly isCreating?: boolean | undefined;
  readonly onDraftChange: (draft: NewLibrary) => void;
  readonly onSubmit: () => void;
  /** Whether the form sits under a heading of its page's, so its own is a second-level one. */
  readonly isNested?: boolean;
}): JSX.Element {
  const { t } = useTranslation();
  const Heading = props.isNested === true ? "h2" : "h1";
  const draft = withHours(props.draft, props.checkEveryHoursToStart);
  const marks = useFormFields(props.failure, failedFields(props.failure, libraryWords(t)));
  // An answer changed takes its field's mark away.
  const setAnswer: SetAnswer = (key, value) => {
    marks.editing(`body.${key}`, props.onDraftChange)({ ...draft, [key]: value });
  };
  return (
    <form onSubmit={submitWith(props.onSubmit)} aria-labelledby="create-library-heading">
      <Heading id="create-library-heading">{t("libraries.createHeading")}</Heading>
      <FormGroup id="create-library-what" heading={t("libraries.groupWhat")}>
        <WhatItHolds draft={draft} setAnswer={setAnswer} markOf={marks.markOf} />
      </FormGroup>
      <FormGroup id="create-library-source" heading={t("libraries.groupSource")}>
        <WhereItIs
          folders={draft.folders ?? []}
          nodes={props.nodes}
          onFoldersChange={(folders) => {
            marks.editing("body.folders", props.onDraftChange)({ ...draft, folders });
          }}
          markOf={marks.markOf}
        />
        <MetadataQuestion draft={draft} setAnswer={setAnswer} />
        <WritableChoice draft={draft} setAnswer={setAnswer} />
      </FormGroup>
      <FormGroup id="create-library-scanning" heading={t("libraries.groupScanning")}>
        <ScanningQuestions
          draft={draft}
          checkEveryHoursToStart={props.checkEveryHoursToStart}
          setAnswer={setAnswer}
          onDraftChange={props.onDraftChange}
        />
      </FormGroup>
      {props.problem === "" ? null : (
        <StatusNote told={{ kind: "problem", text: props.problem, id: marks.problemId }} />
      )}
      <button type="submit" disabled={!hasARoot(draft) || props.isCreating === true}>
        {t("libraries.create")}
      </button>
    </form>
  );
}

/**
 * Creating a library, a page of its own (D361 §4): the form, sent to the server, and its trail up to
 * the list (D367 §8). A created library is scanned at once, and its own page shows in this one's place, so Back
 * from there returns to the list, not to a form already sent.
 */
export function CreateLibraryPage(): JSX.Element {
  const { t } = useTranslation();
  const { navigation } = useServices();
  // The banner's Libraries menu lists the shell's reading, which nothing else tells of the new library.
  const readLibrariesAgain = useReadLibrariesAgain();
  return (
    <section className="libraries">
      <UpTrail upward={{ crumbs: [adminLibrariesCrumb(t)], here: t("libraries.createHeading") }} />
      <LibraryOffer
        onMade={() => {
          navigation.replace({ screen: "libraries" });
        }}
      />
      <CreateLibrary
        onCreated={(libraryId) => {
          readLibrariesAgain();
          navigation.replace({ screen: "library", libraryId });
        }}
      />
    </section>
  );
}

/** What the create-library form offers: the nodes, and the hours between checks a library starts with. */
interface Choices {
  readonly nodes: readonly LibraryNode[];
  readonly checkEveryHoursToStart: number;
}

/** The form's choices once both their reads answered: a failure of either is the form's. */
function choicesOf(
  nodes: Resource<readonly LibraryNode[]>,
  hours: Resource<number>,
): Resource<Choices> {
  if (nodes.state === "failed") {
    return nodes;
  }
  if (hours.state === "failed") {
    return hours;
  }
  if (nodes.state === "loading" || hours.state === "loading") {
    return { state: "loading" };
  }
  return { state: "loaded", value: { nodes: nodes.value, checkEveryHoursToStart: hours.value } };
}

/**
 * The create-library form, sent to the server; a created library is scanned at once. Where its
 * preview warns of something, as videos leaving a library whose folder it is inside, the confirm says
 * so first (D671 §6).
 */
export function CreateLibrary(props: {
  /** Told the new library's id once the server made it. */
  readonly onCreated: (libraryId: number) => void;
  /** Whether the form sits under a heading of its page's. */
  readonly isNested?: boolean;
}): JSX.Element {
  const { t } = useTranslation();
  const [draft, setDraft] = useState(blankLibrary);
  const {
    create,
    requestState: creating,
    held,
    dismiss,
  } = useLibraryCreate((cause) => createProblemText(t, cause, draft.folders ?? []));
  const nodesRead = useNodesRead();
  const hoursRead = useNewLibraryHours(checkEveryHoursToStart);
  const choices = choicesOf(nodesRead, hoursRead);
  const submit = (): void => {
    if (choices.state !== "loaded") {
      return;
    }
    const body = libraryToCreate(withHours(draft, choices.value.checkEveryHoursToStart));
    create(body, (libraryId) => {
      setDraft(blankLibrary());
      props.onCreated(libraryId);
    });
  };
  return (
    <>
      <Loaded
        resource={choices}
        render={(value) => (
          <CreateLibraryForm
            draft={draft}
            nodes={value.nodes}
            checkEveryHoursToStart={value.checkEveryHoursToStart}
            problem={creating.problem ?? ""}
            failure={creating.failure}
            isCreating={creating.isBusy}
            onDraftChange={setDraft}
            onSubmit={submit}
            isNested={props.isNested === true}
          />
        )}
      />
      {held === undefined ? null : <ChangeConfirm change={held} onClose={dismiss} />}
    </>
  );
}
