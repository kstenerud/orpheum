// SPDX-License-Identifier: MPL-2.0

import "./libraries-words.ts";

import type { components } from "@orpheum/sdk/gen/api";
import { useState, type JSX } from "react";
import { libraryFileKinds } from "./library-file-kinds.ts";
import { useTranslation } from "react-i18next";

import { AddRoot } from "./add-root.tsx";
import { attentionLine } from "./attention-lines.ts";
import { usePageAttention } from "./attention-list.tsx";
import { BusyGroup } from "./busy-group.tsx";
import { ChangeConfirm } from "./change-confirm.tsx";
import type { WarnedChange } from "./change-preview.ts";
import { usePickerHosts } from "./file-picker-hosts.ts";
import { placeText } from "./file-picker-path.ts";
import type { PickerHost } from "./file-picker-state.ts";
import { folderNesting, type FolderNesting } from "./folder-nesting.ts";
import {
  useLibraryActions,
  type FolderGive,
  type RootAnswer,
  type Settled,
} from "./library-actions.ts";
import { ConfirmButton, ConfirmDialog } from "./confirm-button.tsx";
import { arrivalMark } from "./focus-navigation.ts";
import { FilingCounts, LibrarySummary, RescanProgress, type Library } from "./libraries.tsx";
import { HoursStepper } from "./hours-stepper.tsx";
import { WarningIcon } from "./icons.tsx";
import { boundedHours } from "./library-draft.ts";
import { Link } from "./link.tsx";
import { Loaded } from "./loaded.tsx";
import { onlyMachineName, useNodesRead, type LibraryNode } from "./nodes-read.ts";
import type { ChangeDetection } from "./library-requests.ts";
import { MoreActions, type MoreAction } from "./more-actions.tsx";
import { RepointDialog } from "./repoint-root.tsx";
import { RescanQuestion } from "./rescan-action.tsx";
import { RootStates } from "./library-root-states.tsx";
import { RootWarning } from "./root-warning.tsx";
import { useLibrariesManagedRead } from "./libraries-reached.ts";
import { Page } from "./page.tsx";
import { adminLibrariesCrumb } from "./upward.ts";
import { StatusNote, useSaveState, type SaveTold } from "./status-note.tsx";
import { ActionChooser, currentLabelOf, type ActionChoice } from "./route-chooser.tsx";
import type { Place } from "./node-folders.ts";

type Root = components["schemas"]["RootBody"];

/** No libraries read, the one same list, so the add's evidence is asked once per folder. */
const noLibraries: readonly Library[] = [];

const outcomeKeys = {
  complete: "libraries.outcomeComplete",
  partial: "libraries.outcomePartial",
  unreadable: "libraries.outcomeUnreadable",
  withheld: "libraries.outcomeWithheld",
} as const;

/** Why a node does not watch a root, as its status said (D272 §9). */
const watchCauseKeys = {
  networkFilesystem: "libraries.watchCauseNetworkFilesystem",
  watchLimit: "libraries.watchCauseWatchLimit",
  unavailable: "libraries.watchCauseUnavailable",
  unreadable: "libraries.watchCauseUnreadable",
  nodeNotConnected: "libraries.watchCauseNodeNotConnected",
  nodeHasNotSaid: "libraries.watchCauseNodeHasNotSaid",
} as const;

/**
 * One root: where it is, how its last scan went, the admin's answer when its removals wait, for
 * each mount point inside it whose disk is missing, the answer that it is gone (D208), and
 * retiring it for good, confirmed first (D231 §7).
 */
export function RootLine(props: {
  readonly root: Root;
  /** The name of its library, which saying it moved calls it by. */
  readonly libraryName?: string;
  /** Whether its library is watched, so whether its node's watching it is worth saying. */
  readonly isWatched?: boolean;
  readonly onAnswer: (root: Root, answer: RootAnswer) => void;
  /** Where it can move to, and saying it did (D241 §6). */
  readonly places?: readonly Place[];
  /** The media machines, which the file picker walks to choose where it is now. */
  readonly hosts?: readonly PickerHost[];
  readonly onRepoint?: (root: Root, to: Place) => void;
  /** Where it sits among the other libraries' folders (D671 §11). */
  readonly nesting?: FolderNesting;
  /** Giving it to another library (D671 §8): the libraries it can go to, and its library now. */
  readonly give?: FolderGive;
  /** The one machine there is, whose folders are written as their paths alone (placeText). */
  readonly onlyMachineName?: string;
}): JSX.Element {
  const { t } = useTranslation();
  const { root, onlyMachineName: only } = props;
  const nesting = props.nesting ?? { holds: [] };
  return (
    <li className="library__folder">
      <div className="library__folder-line">
        <RootWarning root={root} />
        <code>{placeText(root.nodeName, root.rootPath, root.nodeName === only)}</code>{" "}
        {root.lastScanOutcome === "" ? null : <span>{t(outcomeKeys[root.lastScanOutcome])}</span>}
      </div>
      <RootNesting nesting={nesting} />
      {root.scan === undefined ? null : <ScanProgress scan={root.scan} />}
      {props.isWatched === true && root.watch !== undefined ? (
        <RootWatch watch={root.watch} nodeName={root.nodeName} />
      ) : null}
      <RootAnswers root={root} onAnswer={props.onAnswer} />
      <RootRepairs
        root={root}
        libraryName={props.libraryName}
        places={props.places ?? []}
        hosts={props.hosts ?? []}
        onRetire={() => {
          props.onAnswer(root, { kind: "retire" });
        }}
        onRepoint={(to) => props.onRepoint?.(root, to)}
        {...(props.give === undefined ? {} : { give: props.give })}
        {...(only === undefined ? {} : { onlyMachineName: only })}
      />
    </li>
  );
}

/**
 * What a folder's place among the other libraries' folders means (D671 §11): the other library's
 * folder it is inside, and each other library's folder inside it, whose videos are that library's.
 */
function RootNesting(props: { readonly nesting: FolderNesting }): JSX.Element | null {
  const { t } = useTranslation();
  const { within, holds } = props.nesting;
  if (within === undefined && holds.length === 0) {
    return null;
  }
  return (
    <>
      {within === undefined ? null : (
        <p>{t("libraries.rootWithin", { path: within.path, library: within.library })}</p>
      )}
      {holds.map((inner) => (
        <p key={inner.path}>
          {t("libraries.rootHolds", { path: inner.path, library: inner.library })}
        </p>
      ))}
    </>
  );
}

/**
 * Removing a folder from its library, asked once (the owner, 2026-12-11: the preview is the
 * confirmation): what it loses, then what its preview says moves (D671 §6), and Cancel, focused as it
 * opens, beside the irreversible action, as it cannot be undone (ui.md rule 8).
 */
function RetireConfirm(props: {
  readonly change: WarnedChange;
  readonly onClose: () => void;
}): JSX.Element {
  const { t } = useTranslation();
  return (
    <ConfirmDialog
      question={t("libraries.retireRootHeading")}
      consequence={t("libraries.retireRootConsequence")}
      confirmLabel={t("libraries.retireRootConfirm")}
      lines={props.change.warnings}
      onConfirm={props.change.go}
      onClose={props.onClose}
    />
  );
}

/** The confirm of a change held for the admin's answer: a retire's own, any other the change's. */
function HeldConfirm(props: {
  readonly held: WarnedChange | undefined;
  readonly onClose: () => void;
}): JSX.Element | null {
  const { held, onClose } = props;
  if (held === undefined) {
    return null;
  }
  return held.asked === "retire" ? (
    <RetireConfirm change={held} onClose={onClose} />
  ) : (
    <ChangeConfirm change={held} onClose={onClose} />
  );
}

/**
 * A folder's two actions, rarely used, under its own "…" (ui-audit-2026-11-04.md §3, A library):
 * removing it from the library (retiring it, D231 §7), and moving it where it now is, where there is
 * a place to move it to. Removing it asks its preview first, whose confirm focuses keeping it
 * (RetireConfirm); moving it opens the file picker at once (RepointDialog, file-picker.md §5).
 */
function RootRepairs(props: {
  readonly root: Root;
  readonly libraryName: string | undefined;
  readonly places: readonly Place[];
  readonly hosts: readonly PickerHost[];
  readonly onRetire: () => void;
  readonly onRepoint: (to: Place) => void;
  readonly give?: FolderGive;
  /** The one machine there is, whose folders are written as their paths alone (placeText). */
  readonly onlyMachineName?: string;
}): JSX.Element | null {
  const { t } = useTranslation();
  const { root, give, onlyMachineName: only } = props;
  const from = { nodeName: root.nodeName, path: root.rootPath };
  // Its preview is asked first and is its confirm (RetireConfirm), the one question asked.
  const retire: MoreAction = {
    key: "retire",
    label: t("libraries.retireRoot"),
    onChoose: props.onRetire,
  };
  const repoint: MoreAction = {
    key: "repoint",
    label: t("libraries.repoint"),
    dialog: (close) => (
      <RepointDialog
        from={from}
        libraryName={props.libraryName}
        hosts={props.hosts}
        onRepoint={props.onRepoint}
        onClose={close}
        {...(only === undefined ? {} : { onlyMachineName: only })}
      />
    ),
  };
  return (
    <MoreActions
      label={t("libraries.folderMore", {
        place: placeText(from.nodeName, from.path, from.nodeName === only),
      })}
      actions={[
        retire,
        ...(props.places.length === 0 ? [] : [repoint]),
        ...(give === undefined || give.to.length === 0
          ? []
          : [giveAction(t("libraries.giveRoot"), root, give)]),
      ]}
    />
  );
}

/**
 * Giving a folder to another library (D671 §8): a choice among the other libraries, listed in the
 * "…"'s place (D538 §3), its value the library it is a folder of now.
 */
function giveAction(label: string, root: Root, give: FolderGive): MoreAction {
  return {
    key: "give",
    label,
    submenu: {
      value: give.libraryName,
      choices: give.to.map((library) => ({
        key: String(library.id),
        label: library.name,
        onChoose: () => {
          give.onGive(root, library);
        },
      })),
    },
  };
}

/**
 * The answers a root waits for (D208): that its withheld removals are real, and for each mount point
 * inside it whose disk is missing, that the disk is gone for good. Both remove what the library holds,
 * so each asks first in the confirm (ui.md rule 8).
 */
function RootAnswers(props: {
  readonly root: Root;
  readonly onAnswer: (root: Root, answer: RootAnswer) => void;
}): JSX.Element {
  const { t } = useTranslation();
  const { root } = props;
  return (
    <>
      {root.withheldReason === undefined || root.waiting !== undefined ? null : (
        <p>{root.withheldReason}</p>
      )}
      <RootStates
        root={root}
        onApproveRemovals={() => {
          props.onAnswer(root, { kind: "approveRemovals" });
        }}
      />
      {(root.missingMountPaths ?? []).map((mountPath) => (
        <div key={mountPath}>
          {t("libraries.diskMissing")} <code>{mountPath}</code>{" "}
          <ConfirmButton
            label={t("libraries.diskGone")}
            question={t("libraries.diskGoneQuestion")}
            consequence={t("libraries.diskGoneConsequence", { path: mountPath })}
            confirmLabel={t("libraries.diskGoneConfirm")}
            onConfirm={() => {
              props.onAnswer(root, { kind: "diskGone", mountPath });
            }}
          />
        </div>
      ))}
    </>
  );
}

/**
 * Whether a watched library's root is watched by its node (D272 §9), by itself or with another
 * library's folder above it, which the server names (D671 §11); if not, why, the node's cause or the
 * core's of a node that says nothing of it, and that its periodic scan finds what changes meanwhile.
 * The node's own words for why are its log's.
 */
function RootWatch(props: {
  readonly watch: NonNullable<Root["watch"]>;
  readonly nodeName: string;
}): JSX.Element {
  const { t } = useTranslation();
  const { watch } = props;
  if (watch.isWatching || watch.cause === "") {
    return watch.folderAbove === undefined ? (
      <span>{t("libraries.watching")}</span>
    ) : (
      <p>
        {t("libraries.watchingWithAbove", {
          folder: watch.folderAbove.rootPath,
          library: watch.folderAbove.libraryName,
        })}
      </p>
    );
  }
  return (
    <p>
      {t(watchCauseKeys[watch.cause], { node: props.nodeName })} {t("libraries.watchFallback")}
    </p>
  );
}

/**
 * A root's scan in progress (D236 §2): listing the root, then the files it found and how many of
 * the new or changed ones are read; and that one more runs after it, when one was asked for (§3).
 */
function ScanProgress(props: { readonly scan: NonNullable<Root["scan"]> }): JSX.Element {
  const { t } = useTranslation();
  const { scan } = props;
  return (
    <output>
      {scan.isListed
        ? t("libraries.scanReading", {
            count: scan.listedCount,
            read: scan.examinedCount,
            total: scan.toExamineCount,
          })
        : t("libraries.scanListing")}
      {scan.isAnotherScanQueued ? ` ${t("libraries.scanThenAgain")}` : null}
    </output>
  );
}

/** The ways a library notices changes (D184). */
const changeDetections = ["watch", "interval", "manual"] as const;

/** Each way of noticing changes by the catalogue key of its name. */
const changeDetectionKeys = {
  watch: "libraries.changesWatch",
  interval: "libraries.changesInterval",
  manual: "libraries.changesManual",
} as const satisfies Record<Library["changeDetection"], string>;

/**
 * How a library notices changes, chosen again after it was made (the owner, 2026-10-09): watching,
 * checking every so many hours, or when asked; saved at once (the owner, 2026-11-04, Q5), a choice
 * as it is made and the hours at each step of their Stepper, or typed, on Enter or on leaving its
 * field, and saying Saved, or the refusal, beside it. The hours are always held, from 1 to a week, and sent with every choice, so the
 * library keeps them whatever it notices changes by (D541 §1).
 */
export function ChangeDetectionChoice(props: {
  readonly library: Library;
  readonly onSave: (choice: ChangeDetection) => Promise<void>;
}): JSX.Element {
  const { t } = useTranslation();
  const { library } = props;
  const [detection, setDetection] = useState(library.changeDetection);
  const [hours, setHours] = useState(() => boundedHours(library.checkEveryHours, 1));
  const { told, send } = useSentOnce(library, props.onSave);
  const isInterval = detection === "interval";
  const withHours = (chosen: Library["changeDetection"]): ChangeDetection => ({
    changeDetection: chosen,
    checkEveryHours: hours,
  });
  const choices = changeDetections.map((each): ActionChoice => ({
    key: each,
    label: t(changeDetectionKeys[each]),
    isCurrent: each === detection,
    onChoose: () => {
      setDetection(each);
      send(withHours(each));
    },
  }));
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        send(withHours(detection));
      }}
    >
      <ActionChooser
        fieldLabel={t("libraries.changeDetection")}
        current={currentLabelOf(choices)}
        options={choices}
      />{" "}
      {isInterval ? (
        <HoursStepper
          hours={hours}
          onChange={(chosen) => {
            // A step saves at once, and a number typed on Enter or on leaving the field, as every
            // setting does (the owner, 2026-11-04, Q5).
            setHours(chosen);
            send({ changeDetection: detection, checkEveryHours: chosen });
          }}
        />
      ) : null}{" "}
      <StatusNote told={told} />
    </form>
  );
}

/**
 * Sending a way of noticing changes as it is chosen, not the one last sent again; a refused one may
 * be sent again.
 */
function useSentOnce(
  library: Library,
  onSave: (choice: ChangeDetection) => Promise<void>,
): { readonly told: SaveTold; readonly send: (choice: ChangeDetection) => void } {
  const { told, save } = useSaveState();
  const [sent, setSent] = useState(() => choiceKey(library));
  const send = (choice: ChangeDetection): void => {
    if (choiceKey(choice) === sent) {
      return;
    }
    setSent(choiceKey(choice));
    void save(async () => {
      await onSave(choice);
    }).then((isSaved) => {
      if (!isSaved) {
        setSent("");
      }
    });
  };
  return { told, send };
}

/** A way of noticing changes as one string, to tell whether it is the one last sent. */
function choiceKey(choice: ChangeDetection): string {
  return `${choice.changeDetection}:${String(choice.checkEveryHours)}`;
}

/**
 * Adding a folder to the library, where the page offers it, the picker weighing each folder open
 * against every library's folders (add-root-evidence.ts).
 */
function LibraryAddRoot(props: {
  readonly library: Library;
  readonly hosts?: readonly PickerHost[];
  readonly libraries?: readonly Library[];
  readonly onAddRoot?: (to: Place, settled: Settled) => void;
}): JSX.Element | null {
  if (props.onAddRoot === undefined) {
    return null;
  }
  return (
    <AddRoot
      hosts={props.hosts ?? []}
      libraryId={props.library.id}
      libraries={props.libraries ?? noLibraries}
      onAdd={props.onAddRoot}
    />
  );
}

/**
 * A library's folders, each with its state, its place among the other libraries' folders (D671 §11)
 * and its actions, giving it to another library among them (D671 §8).
 */
function LibraryFolders(props: {
  readonly library: Library;
  readonly onAnswer: (root: Root, answer: RootAnswer) => void;
  readonly places?: readonly Place[];
  readonly hosts?: readonly PickerHost[];
  readonly onRepoint?: (root: Root, to: Place) => void;
  readonly libraries?: readonly Library[];
  readonly onGive?: FolderGive["onGive"];
  /** The one machine there is, whose folders are written as their paths alone (placeText). */
  readonly onlyMachineName?: string;
}): JSX.Element {
  const { library, onGive, onlyMachineName: only } = props;
  const libraries = props.libraries ?? [];
  const give: FolderGive | undefined =
    onGive === undefined
      ? undefined
      : {
          libraryName: library.name,
          to: libraries.filter((other) => other.id !== library.id),
          onGive,
        };
  return (
    <ul className="library__folders">
      {(library.roots ?? []).map((root) => (
        <RootLine
          key={`${root.nodeName}:${root.rootPath}`}
          root={root}
          libraryName={library.name}
          isWatched={library.changeDetection === "watch"}
          onAnswer={props.onAnswer}
          places={props.places ?? []}
          hosts={props.hosts ?? []}
          {...(props.onRepoint === undefined ? {} : { onRepoint: props.onRepoint })}
          nesting={folderNesting(root, library.id, libraries)}
          {...(give === undefined ? {} : { give })}
          {...(only === undefined ? {} : { onlyMachineName: only })}
        />
      ))}
    </ul>
  );
}

/**
 * Managing one library, its own page's content (D361 §2): its name and what it is, its folders with
 * their state and the answers about them, adding one, how it notices changes, its files by filing,
 * its scan — again once the scan running ends, while one does (D236 §3) — its rescan (D357), its note,
 * and deleting it, confirmed first (D231 §7).
 */
export function LibraryManagement(props: {
  readonly library: Library;
  readonly note: string;
  readonly onScan: () => void;
  /** Its rescan, every file read again (D392, D535 §5), offered for a library of any kind,
   * once its question is answered Yes, told whether to discard what was made (D535 §6). */
  readonly onRescan?: (isDiscarding: boolean) => void;
  readonly onAnswer: (root: Root, answer: RootAnswer) => void;
  readonly onDelete: () => void;
  readonly places?: readonly Place[];
  /** The media machines, which the file picker walks to add a folder or say where one moved. */
  readonly hosts?: readonly PickerHost[];
  readonly onRepoint?: (root: Root, to: Place) => void;
  /** Adding a folder to it, one of a node's configured roots or a folder inside one (D359 §3), told
   * when the add settled. */
  readonly onAddRoot?: (to: Place, settled: Settled) => void;
  readonly onChangeDetection?: (choice: ChangeDetection) => Promise<void>;
  /** Every library, its own among them: whose folders its folders lie in or hold (D671 §11). */
  readonly libraries?: readonly Library[];
  /** Giving one of its folders to another library (D671 §8). */
  readonly onGive?: FolderGive["onGive"];
  /** What needs the admin of its rescans, each line's words: one that gave up (D832 §1). */
  readonly rescanLines?: readonly string[];
  /** The one machine there is, whose folders are written as their paths alone (placeText). */
  readonly onlyMachineName?: string;
}): JSX.Element {
  const { t } = useTranslation();
  const { library } = props;
  return (
    <>
      <LibrarySummary library={library} />
      <LibraryButtons
        library={library}
        onScan={props.onScan}
        {...(props.onRescan === undefined ? {} : { onRescan: props.onRescan })}
      />
      {(props.rescanLines ?? []).map((line) => (
        <p key={line}>
          <WarningIcon /> {line}
        </p>
      ))}
      {props.note === "" ? null : <output>{props.note}</output>}
      <h2>{t("libraries.foldersHeading")}</h2>
      <LibraryFolders {...props} />
      <LibraryAddRoot {...props} />
      <h2>{t("libraries.scansHeading")}</h2>
      <ChangeDetectionChoice
        library={library}
        onSave={async (choice) => {
          await props.onChangeDetection?.(choice);
        }}
      />
      <FilingCounts library={library} />
      {library.rescan === undefined ? null : <RescanProgress rescan={library.rescan} />}
      <h2>{t("libraries.deleteHeading")}</h2>
      <ConfirmButton
        label={t("libraries.delete")}
        question={t("libraries.deleteQuestion")}
        consequence={t("libraries.deleteConsequence")}
        confirmLabel={t("libraries.deleteConfirm")}
        onConfirm={props.onDelete}
      />
    </>
  );
}

/**
 * A library's scan, first on its page and where focus arrives (ui-audit-2026-11-04.md §3, A
 * library), its Rescan, every file read again, whatever the library holds (D392, D535 §4, §5),
 * then its files.
 */
function LibraryButtons(props: {
  readonly library: Library;
  readonly onScan: () => void;
  readonly onRescan?: (isDiscarding: boolean) => void;
}): JSX.Element {
  const { t } = useTranslation();
  const { library, onRescan } = props;
  const [isAskingToRescan, setIsAskingToRescan] = useState(false);
  return (
    <>
      <p>
        <button type="button" {...arrivalMark} onClick={props.onScan}>
          {(library.roots ?? []).some((root) => root.scan !== undefined)
            ? t("libraries.scanAgainAfter")
            : t("libraries.scan")}
        </button>
        {onRescan === undefined ? null : (
          <>
            {" "}
            <button
              type="button"
              title={t("libraries.rescanHelp")}
              onClick={() => {
                setIsAskingToRescan(true);
              }}
            >
              {t("libraries.rescan")}
            </button>
          </>
        )}{" "}
        <Link to={{ screen: "files", libraryId: library.id }}>{t("libraries.files")}</Link>
      </p>
      {onRescan === undefined || !isAskingToRescan ? null : (
        <RescanQuestion
          isLong
          onRescan={onRescan}
          onClose={() => {
            setIsAskingToRescan(false);
          }}
        />
      )}
    </>
  );
}

/** No media machines, while they are read: one array, so the picker's hosts stay the same. */
const noNodes: readonly LibraryNode[] = [];

/**
 * Every place a root can move to, or a folder be added from: each connected node's configured roots,
 * and the folders browsed to inside them (D359).
 */
function placesOf(nodes: readonly LibraryNode[]): Place[] {
  return nodes
    .filter((node) => node.isConnected)
    .flatMap((node) => (node.rootPaths ?? []).map((path) => ({ nodeName: node.name, path })));
}

/**
 * The lines of a library's rescan that gave up, which lead here and so are said beside its Rescan
 * (D832 §1), in the words Overview says them in.
 */
function useRescanGaveUpLines(libraryId: number): readonly string[] {
  const { t, i18n } = useTranslation();
  return usePageAttention("librarySetup")
    .filter((item) => item.kind === "rescanGaveUp" && item.libraryId === libraryId)
    .map((item) => attentionLine(t, item, i18n.language)?.text ?? "");
}

/**
 * One library's own page, where the admin manages it (D361 §2), at `/libraries/<id>`: its trail up
 * to the list (D367 §8), and the library, from the Libraries page's reading of the list and kept up to date as
 * it is; an id no library has says so.
 */
export function LibraryPage(props: { readonly libraryId: number }): JSX.Element {
  const { t } = useTranslation();
  // The Libraries page's reading (D478, D723 §5), not one of its own beside it.
  const { libraries, readAgain: reload } = useLibrariesManagedRead();
  const actions = useLibraryActions(props.libraryId, reload);
  // The one read of the nodes, the create-library page's too (useNodesRead).
  const nodes = useNodesRead();
  const placeList = nodes.state === "loaded" ? placesOf(nodes.value) : [];
  // Its videos too: a person knows a folder by them, though only a folder is chosen here (D884 §7).
  const hosts = usePickerHosts(nodes.state === "loaded" ? nodes.value : noNodes, {
    isListingFiles: true,
    fileKinds: libraryFileKinds,
  });
  const only = nodes.state === "loaded" ? onlyMachineName(nodes.value) : undefined;
  const rescanLines = useRescanGaveUpLines(props.libraryId);
  const render = (library: Library): JSX.Element => (
    <LibraryManagement
      library={library}
      note={actions.note}
      onScan={actions.scan}
      onRescan={actions.rescan}
      onAnswer={actions.answerAboutRoot}
      onDelete={actions.deleteLibrary}
      places={placeList}
      hosts={hosts}
      onRepoint={actions.repoint}
      onAddRoot={(to, settled) => {
        actions.addRoot(to, libraries.state === "loaded" ? libraries.value : [library], settled);
      }}
      onChangeDetection={actions.setChangeDetection}
      libraries={libraries.state === "loaded" ? libraries.value : [library]}
      onGive={actions.giveRoot}
      rescanLines={rescanLines}
      {...(only === undefined ? {} : { onlyMachineName: only })}
    />
  );
  const name =
    libraries.state === "loaded"
      ? libraries.value.find((each) => each.id === props.libraryId)?.name
      : undefined;
  return (
    <Page
      heading={name ?? t("libraries.heading")}
      upward={{ crumbs: [adminLibrariesCrumb(t)], here: name ?? "" }}
    >
      <BusyGroup isBusy={actions.isActing}>
        <Loaded
          resource={libraries}
          render={(list) => {
            const library = list.find((each) => each.id === props.libraryId);
            return library === undefined ? <p>{t("libraries.notFound")}</p> : render(library);
          }}
        />
      </BusyGroup>
      <HeldConfirm held={actions.held} onClose={actions.dismiss} />
    </Page>
  );
}
