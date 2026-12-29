// SPDX-License-Identifier: MPL-2.0

/**
 * What an admin does with one library on its page (library-manage.tsx), one request at a time
 * (D244 §4), saying in the page's note what each asked for or what went wrong: its scan and rescan,
 * the answers about its folders, moving, adding and giving one away, its change detection and deleting
 * it. A change to what the libraries list (adding, retiring or giving a folder, deleting the library)
 * asks its preview first and is held for the admin's answer where the preview warns of something
 * (D671 §6).
 */

import "./libraries-words.ts";

import type { components } from "@orpheum/sdk/gen/api";
import type { TFunction } from "i18next";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import {
  makeOrHold,
  type AskedChange,
  type ChangePreview,
  type WarnedChange,
} from "./change-preview.ts";
import { isAtOrInside } from "./folder-nesting.ts";
import { useReadLibrariesAgain } from "./libraries-reached.ts";
import {
  useLibraryRequests,
  type ChangeDetection,
  type LibraryRequests,
} from "./library-requests.ts";
import type { Place } from "./node-folders.ts";
import { isRefusedAt, problemText } from "./problem.ts";
import { useServices } from "./services.ts";
import { useRequest } from "./use-request.ts";

type Root = components["schemas"]["RootBody"];
type Library = components["schemas"]["LibraryBody"];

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

/** Giving a folder to another library (D671 §8): its library now, and those it can go to. */
export interface FolderGive {
  readonly libraryName: string;
  readonly to: readonly { readonly id: number; readonly name: string }[];
  readonly onGive: (root: Root, to: { readonly id: number; readonly name: string }) => void;
}

/** What an admin does with a library on its page, one request at a time (D244 §4), and its note. */
export interface LibraryActions {
  readonly note: string;
  readonly isActing: boolean;
  readonly scan: () => void;
  readonly rescan: (isDiscarding: boolean) => void;
  readonly answerAboutRoot: (root: Root, answer: RootAnswer) => void;
  readonly deleteLibrary: () => void;
  readonly repoint: (root: Root, to: Place) => void;
  /**
   * Adds a folder to the library, whose folders are roots; libraries are every library's. settled
   * hears how the ask ended: made, or held for the admin's answer, or refused, in the refusal's words.
   */
  readonly addRoot: (to: Place, libraries: readonly Library[], settled?: Settled) => void;
  /** Gives one of its folders to another library (D671 §8). */
  readonly giveRoot: FolderGive["onGive"];
  readonly setChangeDetection: (choice: ChangeDetection) => Promise<void>;
  /** A change whose preview warned of something, held for the admin's answer (D671 §6). */
  readonly held: WarnedChange | undefined;
  readonly dismiss: () => void;
}

/**
 * How an ask a page waits on ended (the file picker's, busy until it hears): made, or held for the
 * admin's answer (D671 §6), else refused, in the words the note says it in.
 */
export type Settled = (
  outcome: { readonly isRefused: false } | { readonly isRefused: true; readonly refusal: string },
) => void;

/** How an action's refusal is said where the page knows better words; undefined where it does not. */
type Refused = (cause: unknown) => string | undefined;

/** An action run with the click's idempotency key. */
type Action = (idempotencyKey: string) => Promise<void>;

/**
 * How a change asked through its preview is made: the refusal's words where the page knows better,
 * and the change whose own confirm asks it whatever the preview says (AskedChange).
 */
interface WarnedHow {
  readonly refused?: Refused;
  readonly asked?: AskedChange;
  /** Hears how the ask ended, once it has: made or held, else refused. */
  readonly settled?: Settled | undefined;
}

/**
 * The library's note, and its actions run one at a time: the note says what an action asked for,
 * or what went wrong with it. A change to its folders is asked through its preview first (D671 §6):
 * made at once where the preview warns of nothing, else held, and made only once the admin goes on.
 */
function useLibraryNote(): {
  readonly note: string;
  readonly setNote: (note: string) => void;
  readonly act: (action: Action, refused?: Refused, settled?: Settled) => void;
  readonly warned: (preview: () => Promise<ChangePreview>, make: Action, how?: WarnedHow) => void;
  readonly held: WarnedChange | undefined;
  readonly dismiss: () => void;
  readonly isActing: boolean;
} {
  const { t } = useTranslation();
  const [note, setNote] = useState("");
  const [held, setHeld] = useState<WarnedChange | undefined>(undefined);
  const acting = useRequest(() => "");
  const act = (action: Action, refused?: Refused, settled?: Settled): void => {
    acting.runRequest(async (idempotencyKey) => {
      try {
        await action(idempotencyKey);
        settled?.({ isRefused: false });
      } catch (cause: unknown) {
        const refusal = refused?.(cause) ?? problemText(t, cause);
        setNote(refusal);
        settled?.({ isRefused: true, refusal });
      }
    });
  };
  const warned = (preview: () => Promise<ChangePreview>, make: Action, how?: WarnedHow): void => {
    const { refused, asked, settled } = how ?? {};
    act(
      async (idempotencyKey) => {
        await makeOrHold(t, {
          preview,
          make: () => make(idempotencyKey),
          hold: (warnings) => {
            const go = (): void => {
              act(make, refused);
            };
            setHeld(asked === undefined ? { warnings, go } : { warnings, go, asked });
          },
          isAlwaysHeld: asked !== undefined,
        });
      },
      refused,
      settled,
    );
  };
  return {
    note,
    setNote,
    act,
    warned,
    held,
    dismiss: () => {
      setHeld(undefined);
    },
    isActing: acting.isBusy,
  };
}

/** The library's Scan now and its Rescan (D535 §5), each saying what it asked for in the note. */
function useScanActions(
  noted: Pick<ReturnType<typeof useLibraryNote>, "act" | "setNote"> & {
    readonly reload: () => void;
    readonly requests: LibraryRequests;
  },
): Pick<LibraryActions, "scan" | "rescan"> {
  const { t } = useTranslation();
  const { act, setNote, reload, requests } = noted;
  return {
    scan: () => {
      act(async (idempotencyKey) => {
        const scanAnswer = await requests.scan(idempotencyKey);
        const notGiven =
          scanAnswer.notGivenRootCount > 0
            ? ` ${t("libraries.scanNotGiven", { count: scanAnswer.notGivenRootCount })}`
            : "";
        setNote(`${t("libraries.scanning", { count: scanAnswer.askedRootCount })}${notGiven}`);
      });
    },
    rescan: (isDiscarding) => {
      act(async (idempotencyKey) => {
        const isStarted = await requests.rescan(isDiscarding, idempotencyKey);
        setNote(isStarted ? t("libraries.rescanStarted") : t("libraries.rescanRunning"));
        reload();
      });
    },
  };
}

/** What the folder actions are given: the note's, the libraries read again, and the requests. */
type Noted = Pick<ReturnType<typeof useLibraryNote>, "act" | "warned" | "setNote"> & {
  readonly reload: () => void;
  readonly requests: LibraryRequests;
};

/**
 * The library's folders: the answers about one, moving one, adding one and giving one away. Retiring,
 * adding and giving one are asked through their previews first (D671 §6).
 */
function useFolderActions(
  noted: Noted & { readonly libraryId: number },
): Pick<LibraryActions, "answerAboutRoot" | "repoint" | "addRoot" | "giveRoot"> {
  const { t } = useTranslation();
  const { act, warned, setNote, reload, requests, libraryId } = noted;
  return {
    answerAboutRoot: (root, answer) => {
      const answered: Action = async (idempotencyKey) => {
        await requests.answerAboutRoot(rootAnswerRequest(root, answer), idempotencyKey);
        reload();
      };
      if (answer.kind === "retire") {
        // The preview is the confirm: held, and so asked, even where nothing moves elsewhere.
        warned(() => requests.previewRetire(root), answered, { asked: "retire" });
      } else {
        act(answered);
      }
    },
    repoint: (root, to) => {
      act(async (idempotencyKey) => {
        const movedFileCount = await requests.repoint({ root, to }, idempotencyKey);
        setNote(t("libraries.repointed", { count: movedFileCount }));
        reload();
      });
    },
    addRoot: (to, libraries, settled) => {
      warned(
        () => requests.previewAddRoot(to),
        async (idempotencyKey) => {
          await requests.addRoot(to, idempotencyKey);
          setNote(t("libraries.rootAdded", { path: to.path }));
          reload();
        },
        // The server refuses a folder at or inside one the library reads, and one another library
        // has; the note names that folder (the first beta install, 2026-11-19, #17; D671 §2), any
        // other refusal problemText's words.
        {
          refused: (cause) =>
            isRefusedAt(cause, "body.path")
              ? addRefusal(t, { to, libraryId, libraries })
              : undefined,
          settled,
        },
      );
    },
    giveRoot: (root, to) => {
      const give = { root, toLibraryId: to.id };
      warned(
        () => requests.previewGive(give),
        async (idempotencyKey) => {
          await requests.giveRoot(give, idempotencyKey);
          setNote(t("libraries.given", { path: root.rootPath, library: to.name }));
          reload();
        },
        // Refused where the other library reads the folder already, or one above it.
        {
          refused: (cause) =>
            isRefusedAt(cause, "body.path")
              ? t("libraries.giveRefused", { path: root.rootPath, library: to.name })
              : undefined,
        },
      );
    },
  };
}

/**
 * Why adding to was refused, where the page knows: the library's own folder it is at or inside, or
 * another library's folder at it; undefined where neither, for problemText's words.
 */
function addRefusal(
  t: TFunction,
  refused: {
    readonly to: Place;
    readonly libraryId: number;
    readonly libraries: readonly Library[];
  },
): string | undefined {
  const { to, libraryId, libraries } = refused;
  const own = libraries.find((library) => library.id === libraryId)?.roots ?? [];
  const covering = own.find(
    (root) => root.nodeName === to.nodeName && isAtOrInside(to.path, root.rootPath),
  );
  if (covering !== undefined) {
    return covering.rootPath === to.path
      ? t("libraries.rootAlready", { path: to.path })
      : t("libraries.rootInside", { path: to.path, covering: covering.rootPath });
  }
  const taken = libraries.find((library) =>
    (library.roots ?? []).some(
      (root) => root.nodeName === to.nodeName && root.rootPath === to.path,
    ),
  );
  return taken === undefined
    ? undefined
    : t("libraries.rootTaken", { path: to.path, library: taken.name });
}

/**
 * What the admin does with the library on its page. Deleting it, asked through its preview first
 * (D671 §6), goes back to the list, where it is no longer listed (D361 §2).
 */
export function useLibraryActions(libraryId: number, reload: () => void): LibraryActions {
  const { navigation } = useServices();
  const { note, setNote, act, warned, held, dismiss, isActing } = useLibraryNote();
  const readLibrariesAgain = useReadLibrariesAgain();
  const requests = useLibraryRequests(libraryId);
  return {
    note,
    isActing,
    held,
    dismiss,
    ...useScanActions({ act, setNote, reload, requests }),
    ...useFolderActions({ act, warned, setNote, reload, requests, libraryId }),
    setChangeDetection: async (choice) => {
      await requests.setChangeDetection(choice);
      reload();
    },
    deleteLibrary: () => {
      warned(
        () => requests.previewDelete(),
        async () => {
          await requests.deleteLibrary();
          // The banner's Libraries menu would list it still.
          readLibrariesAgain();
          navigation.go({ screen: "libraries" });
        },
      );
    },
  };
}
