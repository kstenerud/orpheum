// SPDX-License-Identifier: MPL-2.0

import "./libraries-words.ts";

import type { Api, components } from "@orpheum/sdk";
import { useState, type JSX } from "react";
import { useTranslation } from "react-i18next";

import { AddRoot } from "./add-root.tsx";
import { BusyGroup } from "./busy-group.tsx";
import { ConfirmButton, ConfirmDialog } from "./confirm-button.tsx";
import { arrivalMark } from "./focus-navigation.ts";
import { idempotent } from "./idempotent.ts";
import { FilingCounts, LibrarySummary, RescanProgress, type Library } from "./libraries.tsx";
import { HoursStepper } from "./hours-stepper.tsx";
import { boundedHours } from "./library-draft.ts";
import { Link } from "./link.tsx";
import { Loaded } from "./loaded.tsx";
import { useNodesRead, type LibraryNode } from "./nodes-read.ts";
import { dataOrThrow, isRefusedAt, problemText, throwIfRefused } from "./problem.ts";
import { MoreActions, type MoreAction } from "./more-actions.tsx";
import { RepointDialog, type Place } from "./repoint-root.tsx";
import { discardQuery, RescanQuestion } from "./rescan-action.tsx";
import { RootWarning } from "./root-warning.tsx";
import { useLibrariesReachedRead, useReadLibrariesAgain } from "./libraries-reached.ts";
import { useServices } from "./services.tsx";
import { UpTrail } from "./up-trail.tsx";
import { adminLibrariesCrumb } from "./upward.ts";
import { useRequest } from "./use-request.ts";
import { StatusNote, useSaveState, type SaveTold } from "./status-note.tsx";
import { ActionChooser, currentLabelOf, type ActionChoice } from "./route-chooser.tsx";

type Root = components["schemas"]["RootBody"];

const outcomeKeys = {
  complete: "libraries.outcomeComplete",
  unreadable: "libraries.outcomeUnreadable",
  withheld: "libraries.outcomeWithheld",
} as const;

/** Why a node does not watch a root, as its status said (D272 §9). */
const watchCauseKeys = {
  networkFilesystem: "libraries.watchCauseNetworkFilesystem",
  watchLimit: "libraries.watchCauseWatchLimit",
  unavailable: "libraries.watchCauseUnavailable",
  unreadable: "libraries.watchCauseUnreadable",
} as const;

/**
 * An admin's answer about a root (D208): its withheld removals are real, the disk missing from
 * one of the mount points inside it is gone for good, or the root itself is, and is retired
 * (D231 §7).
 */
export type RootAnswer =
  | { readonly kind: "approveRemovals" }
  | { readonly kind: "diskGone"; readonly mountPath: string }
  | { readonly kind: "retire" };

/**
 * Where an answer goes and what it sends: removals and a retire name the root's own path; a disk
 * gone names the missing mount point's, one of those the root lists, which is what the server
 * looks up.
 */
export function rootAnswerRequest(
  root: Root,
  answer: RootAnswer,
): {
  readonly endpoint:
    | "/libraries/{id}/roots/removals"
    | "/libraries/{id}/roots/mount-gone"
    | "/libraries/{id}/roots/retire";
  readonly body: { readonly nodeName: string; readonly path: string };
} {
  switch (answer.kind) {
    case "approveRemovals":
      return {
        endpoint: "/libraries/{id}/roots/removals",
        body: { nodeName: root.nodeName, path: root.rootPath },
      };
    case "diskGone":
      return {
        endpoint: "/libraries/{id}/roots/mount-gone",
        body: { nodeName: root.nodeName, path: answer.mountPath },
      };
    case "retire":
      return {
        endpoint: "/libraries/{id}/roots/retire",
        body: { nodeName: root.nodeName, path: root.rootPath },
      };
  }
}

/**
 * One root: where it is, how its last scan went, the admin's answer when its removals wait, for
 * each mount point inside it whose disk is missing, the answer that it is gone (D208), and
 * retiring it for good, confirmed first (D231 §7).
 */
export function RootLine(props: {
  readonly root: Root;
  /** Whether its library is watched, so whether its node's watching it is worth saying. */
  readonly isWatched?: boolean;
  readonly onAnswer: (root: Root, answer: RootAnswer) => void;
  /** Where it can move to, and saying it did (D241 §6). */
  readonly places?: readonly Place[];
  readonly onRepoint?: (root: Root, to: Place) => void;
}): JSX.Element {
  const { t } = useTranslation();
  const { root } = props;
  return (
    <li className="library__folder">
      <div className="library__folder-line">
        <RootWarning root={root} />
        <code>{t("libraries.root", { node: root.nodeName, path: root.rootPath })}</code>{" "}
        {root.lastScanOutcome === "" ? null : <span>{t(outcomeKeys[root.lastScanOutcome])}</span>}
      </div>
      {root.scan === undefined ? null : <ScanProgress scan={root.scan} />}
      {props.isWatched === true && root.watch !== undefined ? (
        <RootWatch watch={root.watch} />
      ) : null}
      <RootAnswers root={root} onAnswer={props.onAnswer} />
      <RootRepairs
        root={root}
        places={props.places ?? []}
        onRetire={() => {
          props.onAnswer(root, { kind: "retire" });
        }}
        onRepoint={(to) => props.onRepoint?.(root, to)}
      />
    </li>
  );
}

/**
 * A folder's two actions, rarely used, under its own "…" (ui-audit-2026-11-04.md §3, A library):
 * removing it from the library (retiring it, D231 §7), and moving it where it now is, where there is
 * a place to move it to. Each opens a dialog whose least harmful choice, keeping it, is focused as it
 * opens.
 */
function RootRepairs(props: {
  readonly root: Root;
  readonly places: readonly Place[];
  readonly onRetire: () => void;
  readonly onRepoint: (to: Place) => void;
}): JSX.Element | null {
  const { t } = useTranslation();
  const from = { nodeName: props.root.nodeName, path: props.root.rootPath };
  const retire: MoreAction = {
    key: "retire",
    label: t("libraries.retireRoot"),
    dialog: (close) => (
      <ConfirmDialog
        question={t("libraries.retireRootHeading")}
        consequence={t("libraries.retireRootConsequence")}
        confirmLabel={t("libraries.retireRootConfirm")}
        onConfirm={props.onRetire}
        onClose={close}
      />
    ),
  };
  const repoint: MoreAction = {
    key: "repoint",
    label: t("libraries.repoint"),
    dialog: (close) => (
      <RepointDialog
        from={from}
        places={props.places}
        onRepoint={props.onRepoint}
        onClose={close}
      />
    ),
  };
  return (
    <MoreActions
      label={t("libraries.folderMore", { node: from.nodeName, path: from.path })}
      actions={props.places.length === 0 ? [retire] : [retire, repoint]}
    />
  );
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
      {root.withheldReason === undefined ? null : <p>{root.withheldReason}</p>}
      {root.lastScanOutcome === "withheld" ? (
        <ConfirmButton
          label={t("libraries.approveRemovals")}
          question={t("libraries.approveRemovalsQuestion")}
          consequence={t("libraries.approveRemovalsConsequence")}
          confirmLabel={t("libraries.approveRemovalsConfirm")}
          onConfirm={() => {
            props.onAnswer(root, { kind: "approveRemovals" });
          }}
        />
      ) : null}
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
 * Whether a watched library's root is watched by its node (D272 §9): if not, why, and that its
 * periodic scan finds what changes meanwhile.
 */
function RootWatch(props: { readonly watch: NonNullable<Root["watch"]> }): JSX.Element {
  const { t } = useTranslation();
  const { watch } = props;
  if (watch.isWatching || watch.cause === "") {
    return <span>{t("libraries.watching")}</span>;
  }
  return (
    <p>
      {t(watchCauseKeys[watch.cause])} {t("libraries.watchFallback")}
      {watch.reason === undefined ? null : <small> {watch.reason}</small>}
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

/** How a library notices changes, as the API takes it (D184). */
export type ChangeDetection = Pick<Library, "changeDetection" | "checkEveryHours">;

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
  readonly onRepoint?: (root: Root, to: Place) => void;
  /** Adding a folder to it, one of a node's configured roots or a folder inside one (D359 §3). */
  readonly onAddRoot?: (to: Place) => void;
  readonly onChangeDetection?: (choice: ChangeDetection) => Promise<void>;
}): JSX.Element {
  const { t } = useTranslation();
  const { library } = props;
  return (
    <article className="library" aria-labelledby="library-heading">
      <h1 id="library-heading">{library.name}</h1>
      <LibrarySummary library={library} />
      <LibraryButtons
        library={library}
        onScan={props.onScan}
        {...(props.onRescan === undefined ? {} : { onRescan: props.onRescan })}
      />
      {props.note === "" ? null : <output>{props.note}</output>}
      <h2>{t("libraries.foldersHeading")}</h2>
      <ul className="library__folders">
        {(library.roots ?? []).map((root) => (
          <RootLine
            key={`${root.nodeName}:${root.rootPath}`}
            root={root}
            isWatched={props.library.changeDetection === "watch"}
            onAnswer={props.onAnswer}
            places={props.places ?? []}
            {...(props.onRepoint === undefined ? {} : { onRepoint: props.onRepoint })}
          />
        ))}
      </ul>
      {props.onAddRoot === undefined ? null : (
        <AddRoot places={props.places ?? []} onAdd={props.onAddRoot} />
      )}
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
    </article>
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

/** What an admin does with a library on its page, one request at a time (D244 §4), and its note. */
interface LibraryActions {
  readonly note: string;
  readonly isActing: boolean;
  readonly scan: () => void;
  readonly rescan: (isDiscarding: boolean) => void;
  readonly answerAboutRoot: (root: Root, answer: RootAnswer) => void;
  readonly deleteLibrary: () => void;
  readonly repoint: (root: Root, to: Place) => void;
  /** Adds a folder to the library, whose folders are roots. */
  readonly addRoot: (to: Place, roots: readonly Root[]) => void;
  readonly setChangeDetection: (choice: ChangeDetection) => Promise<void>;
}

/**
 * The library's note, and its actions run one at a time: the note says what an action asked for,
 * or what went wrong with it.
 */
function useLibraryNote(): {
  readonly note: string;
  readonly setNote: (note: string) => void;
  readonly act: (action: (idempotencyKey: string) => Promise<void>) => void;
  readonly isActing: boolean;
} {
  const { t } = useTranslation();
  const [note, setNote] = useState("");
  const acting = useRequest(() => "");
  const act = (action: (idempotencyKey: string) => Promise<void>): void => {
    acting.runRequest(async (idempotencyKey) => {
      try {
        await action(idempotencyKey);
      } catch (cause: unknown) {
        setNote(problemText(t, cause));
      }
    });
  };
  return { note, setNote, act, isActing: acting.isBusy };
}

/** The library's Scan now and its Rescan (D535 §5), each saying what it asked for in the note. */
function useScanActions(
  libraryId: number,
  noted: Pick<ReturnType<typeof useLibraryNote>, "act" | "setNote"> & {
    readonly reload: () => void;
  },
): Pick<LibraryActions, "scan" | "rescan"> {
  const { t } = useTranslation();
  const { api } = useServices();
  const { act, setNote, reload } = noted;
  return {
    scan: () => {
      act(async (idempotencyKey) => {
        const scanAnswer = await scanLibrary(api, libraryId, idempotencyKey);
        const notGiven =
          scanAnswer.notGivenRootCount > 0
            ? ` ${t("libraries.scanNotGiven", { count: scanAnswer.notGivenRootCount })}`
            : "";
        setNote(`${t("libraries.scanning", { count: scanAnswer.askedRootCount })}${notGiven}`);
      });
    },
    rescan: (isDiscarding) => {
      act(async (idempotencyKey) => {
        const answer = dataOrThrow(
          await api.POST("/libraries/{id}/rescan", {
            params: { path: { id: libraryId }, query: discardQuery(isDiscarding) },
            ...idempotent(idempotencyKey),
          }),
        );
        setNote(answer.isStarted ? t("libraries.rescanStarted") : t("libraries.rescanRunning"));
        reload();
      });
    },
  };
}

/** The library's folders: the answers about one, moving one and adding one. */
function useFolderActions(
  libraryId: number,
  noted: Pick<ReturnType<typeof useLibraryNote>, "act" | "setNote"> & {
    readonly reload: () => void;
  },
): Pick<LibraryActions, "answerAboutRoot" | "repoint" | "addRoot"> {
  const { t } = useTranslation();
  const { api } = useServices();
  const { act, setNote, reload } = noted;
  return {
    answerAboutRoot: (root, answer) => {
      act(async (idempotencyKey) => {
        await sendRootAnswer(
          api,
          { libraryId, request: rootAnswerRequest(root, answer) },
          idempotencyKey,
        );
        reload();
      });
    },
    repoint: (root, to) => {
      act(async (idempotencyKey) => {
        const movedFileCount = await repointRoot(api, { root, to }, idempotencyKey);
        setNote(t("libraries.repointed", { count: movedFileCount }));
        reload();
      });
    },
    addRoot: (to, roots) => {
      act(async (idempotencyKey) => {
        try {
          await addLibraryRoot(api, { libraryId, to }, idempotencyKey);
        } catch (cause: unknown) {
          // The server refuses a folder at or inside one the library reads; the note names that one
          // (the first beta install, 2026-11-19, #17), any other refusal problemText's words.
          const covering = isRefusedAt(cause, "body.path") ? coveringRoot(roots, to) : undefined;
          if (covering === undefined) {
            throw cause;
          }
          setNote(
            covering.rootPath === to.path
              ? t("libraries.rootAlready", { path: to.path })
              : t("libraries.rootInside", { path: to.path, covering: covering.rootPath }),
          );
          return;
        }
        setNote(t("libraries.rootAdded", { path: to.path }));
        reload();
      });
    },
  };
}

/**
 * What the admin does with the library on its page. Deleting it goes back to the list, where it is
 * no longer listed (D361 §2).
 */
function useLibraryActions(libraryId: number, reload: () => void): LibraryActions {
  const { api, navigation } = useServices();
  const { note, setNote, act, isActing } = useLibraryNote();
  const readLibrariesAgain = useReadLibrariesAgain();
  return {
    note,
    isActing,
    ...useScanActions(libraryId, { act, setNote, reload }),
    ...useFolderActions(libraryId, { act, setNote, reload }),
    setChangeDetection: async (choice) => {
      throwIfRefused(
        await api.PUT("/libraries/{id}/change-detection", {
          params: { path: { id: libraryId } },
          body: choice,
        }),
      );
      reload();
    },
    deleteLibrary: () => {
      act(async () => {
        throwIfRefused(
          await api.DELETE("/libraries/{id}", { params: { path: { id: libraryId } } }),
        );
        // The banner's Libraries menu would list it still.
        readLibrariesAgain();
        navigation.go({ screen: "libraries" });
      });
    },
  };
}

/**
 * Asks for a scan of a library's roots, and says how many it asked for, and how many folders it did
 * not, their media node not given them (the owner, 2026-12-07).
 */
async function scanLibrary(
  api: Api,
  libraryId: number,
  idempotencyKey: string,
): Promise<{ readonly askedRootCount: number; readonly notGivenRootCount: number }> {
  const scanAnswer = dataOrThrow(
    await api.POST("/libraries/{id}/scan", {
      params: { path: { id: libraryId } },
      ...idempotent(idempotencyKey),
    }),
  );
  return scanAnswer;
}

/** Sends the admin's answer about one of a library's roots. */
async function sendRootAnswer(
  api: Api,
  answer: { readonly libraryId: number; readonly request: ReturnType<typeof rootAnswerRequest> },
  idempotencyKey: string,
): Promise<void> {
  throwIfRefused(
    await api.POST(answer.request.endpoint, {
      params: { path: { id: answer.libraryId } },
      body: answer.request.body,
      ...idempotent(idempotencyKey),
    }),
  );
}

/** Says a library's folder moved to another place, and how many files went with it (D429 §2). */
async function repointRoot(
  api: Api,
  move: { readonly root: Root; readonly to: Place },
  idempotencyKey: string,
): Promise<number> {
  const { root, to } = move;
  const moved = dataOrThrow(
    await api.POST("/repoints", {
      body: {
        nodeName: root.nodeName,
        path: root.rootPath,
        newNodeName: to.nodeName,
        newPath: to.path,
      },
      ...idempotent(idempotencyKey),
    }),
  );
  return moved.livePlaceCount;
}

/** Adds a folder to a library, which the server scans (D359 §3). */
async function addLibraryRoot(
  api: Api,
  adding: { readonly libraryId: number; readonly to: Place },
  idempotencyKey: string,
): Promise<void> {
  throwIfRefused(
    await api.POST("/libraries/{id}/roots", {
      params: { path: { id: adding.libraryId } },
      body: { nodeName: adding.to.nodeName, path: adding.to.path },
      ...idempotent(idempotencyKey),
    }),
  );
}

/** The library's folder on place's node that place is at or inside; none when it is in none. */
function coveringRoot(roots: readonly Root[], place: Place): Root | undefined {
  return roots.find(
    (root) =>
      root.nodeName === place.nodeName &&
      (place.path === root.rootPath ||
        place.path.startsWith(root.rootPath === "/" ? "/" : `${root.rootPath}/`)),
  );
}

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
 * One library's own page, where the admin manages it (D361 §2), at `/libraries/<id>`: its trail up
 * to the list (D367 §8), and the library, from the shell's reading of the list and kept up to date as
 * it is; an id no library has says so.
 */
export function LibraryPage(props: { readonly libraryId: number }): JSX.Element {
  const { t } = useTranslation();
  // The shell's one reading, as the Libraries page lists (D478), not one of its own beside it.
  const { libraries, readAgain: reload } = useLibrariesReachedRead();
  const actions = useLibraryActions(props.libraryId, reload);
  // The one read of the nodes, the create-library page's too (useNodesRead).
  const nodes = useNodesRead();
  const placeList = nodes.state === "loaded" ? placesOf(nodes.value) : [];
  const render = (library: Library): JSX.Element => (
    <LibraryManagement
      library={library}
      note={actions.note}
      onScan={actions.scan}
      onRescan={actions.rescan}
      onAnswer={actions.answerAboutRoot}
      onDelete={actions.deleteLibrary}
      places={placeList}
      onRepoint={actions.repoint}
      onAddRoot={(to) => {
        actions.addRoot(to, library.roots ?? []);
      }}
      onChangeDetection={actions.setChangeDetection}
    />
  );
  return (
    <section className="libraries">
      <UpTrail
        upward={{
          crumbs: [adminLibrariesCrumb(t)],
          here:
            libraries.state === "loaded"
              ? (libraries.value.find((each) => each.id === props.libraryId)?.name ?? "")
              : "",
        }}
      />
      <BusyGroup isBusy={actions.isActing}>
        <Loaded
          resource={libraries}
          render={(list) => {
            const library = list.find((each) => each.id === props.libraryId);
            return library === undefined ? <p>{t("libraries.notFound")}</p> : render(library);
          }}
        />
      </BusyGroup>
    </section>
  );
}
