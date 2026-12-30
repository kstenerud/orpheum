// SPDX-License-Identifier: MPL-2.0

/**
 * A restore from the web (file-picker.md §9.1–§9.3), its requests and its timers: the backups' two
 * folders as the file picker's one machine, Use this backup's check and its Cancel, the question's
 * two passwords and their Enter, the restore asked, and the wait for the server to say which came
 * back, by GET /health. Its requests are an admin's, or a new server's under the setup code
 * (restore-calls.ts, §9.4), one flow for both. The views are restore-backup.tsx and
 * restore-question.tsx.
 */

import "./restore-words.ts";

import type { components } from "@orpheum/sdk/gen/api";
import type { TFunction } from "i18next";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { useTranslation } from "react-i18next";

import type { PickerWants } from "./file-picker-hooks.ts";
import type { PickerPlace, PickerRoot } from "./file-picker-path.ts";
import type { PickerHost, PickerListing } from "./file-picker-state.ts";
import { focusWithTheBrowsersRing } from "./focus-navigation.ts";
import { folderAbove, folderName } from "./node-folders.ts";
import { ApiProblem, dataOrThrow, isRefusedAt, problemText } from "./problem.ts";
import type { Resource } from "./resource.ts";
import {
  adminRestoreCalls,
  setupRestoreCalls,
  type RestoreCalls,
  type RestoreCheck,
  type RestorePlace,
} from "./restore-calls.ts";
import { useServices } from "./services.ts";
import { useMe } from "./signed-in-me.ts";
import { useResource } from "./use-resource.ts";

/** What /health says of the last restore. */
type RestoreOutcome = components["schemas"]["HealthRestore"]["status"];

/** A backup chosen: where it is, and when it was made, as the listing said. */
export interface ChosenBackup {
  readonly place: RestorePlace["place"];
  readonly name: string;
  readonly madeAtMs: number | undefined;
}

/** What the question's Restore was refused for: each field's words, and any other reason. */
export interface RestoreRefused {
  readonly ownPassword?: string;
  readonly keysPassword?: string;
  readonly other?: string;
}

/** The question, about the backup checked; isSending while Restore is asked. */
interface RestoreAsking {
  readonly kind: "asking";
  readonly backup: ChosenBackup;
  readonly check: RestoreCheck;
  readonly isSending: boolean;
  readonly refused: RestoreRefused;
}

/** Where the restore is. */
export type RestoreStep =
  /** In the picker; isReading while Use this backup's check runs; refusal, why the last one can't. */
  | { readonly kind: "choosing"; readonly isReading: boolean; readonly refusal?: string }
  | RestoreAsking
  /** Asked: the page waits for the server. */
  | {
      readonly kind: "waiting";
      readonly restoreId: string;
      readonly isRestartedBySelf: boolean;
      /** The address to open where the page may not come back by itself; else empty (§9.3). */
      readonly addressToOpen: string;
    };

/** What the question's fields hold as Restore is pressed. */
export interface RestoreAsked {
  readonly ownPassword: string;
  readonly keysPassword: string;
  /** Whether the tick to restore without the keys is set. */
  readonly isWithoutKeys: boolean;
}

/**
 * Whether the page may not come back by itself once the server is restored (file-picker.md §9.3):
 * it is reached at other names or ports, or, restored without its keys, given a new certificate.
 */
export function isPageLeftBehind(check: RestoreCheck): boolean {
  return check.isReachChanged || check.isCertificateNewWithoutKeys;
}

/** The file names a backup may have (file-picker.md §9.1): shown at first; any other is hidden. */
const backupNames = [
  /^orpheum-backup-.*\.tar\.gz$/u,
  /^backup-.*\.tar\.gz$/u,
  /^pre-restore-.*\.tar\.gz$/u,
  /^pre-migrate-v.*\.sqlite$/u,
];

/** Whether a file's name is one a backup may have. */
function isBackupName(name: string): boolean {
  return backupNames.some((pattern) => pattern.test(name));
}

/**
 * What the restore asks of the picker: any file may be chosen, those named as backups are shown at
 * first, in the server's order, newest first, and Use says "Use this backup".
 */
export function backupWants(useLabel: string): PickerWants {
  return {
    isChoosable: () => true,
    isShownAtFirst: (file) => isBackupName(file.name),
    isHostOrderKept: true,
    useLabel,
  };
}

/** A readable listing of a folder's files, in the order given, and no folders inside it. */
function filesListing(files: readonly string[]): PickerListing {
  return {
    state: "readable",
    isStillWaiting: false,
    folders: [],
    files,
    hiddenCount: 0,
    linkCount: 0,
    unreadableNameCount: 0,
    isFilesCut: false,
    notAllowedFolders: [],
    notAllowedFiles: [],
    unlistedFileCount: 0,
  };
}

/**
 * The server as the picker's one machine, named name, its folders the backups folder and, where
 * there is one, the copies folder (file-picker.md §9.1). Each folder's files are asked afresh as it
 * opens, so a backup put there since shows; a path in neither is missing, as the server never takes a
 * path (§9.2).
 */
export function restoreHost(
  name: string,
  places: readonly RestorePlace[],
  readPlaces: (signal: AbortSignal) => Promise<readonly RestorePlace[]>,
): PickerHost {
  const roots: PickerRoot[] = places.map((place) => ({ path: place.directory }));
  return {
    name,
    isAnswering: true,
    roots,
    list: async (path, signal) => {
      const place = (await readPlaces(signal)).find((each) => each.directory === path);
      return place === undefined
        ? { ...filesListing([]), state: "missing" }
        : filesListing((place.files ?? []).map((file) => file.name));
    },
  };
}

/** The backup a place chosen in the picker names, with when the listing said it was made. */
function chosenBackup(
  chosen: PickerPlace,
  places: readonly RestorePlace[],
): ChosenBackup | undefined {
  const name = folderName(chosen.path);
  const place = places.find((each) => each.directory === folderAbove(chosen.path, "/"));
  if (place === undefined) {
    return undefined;
  }
  const file = (place.files ?? []).find((each) => each.name === name);
  return { place: place.place, name, madeAtMs: file?.madeAtMs };
}

/** The restore's whole way, from the picker to the wait. */
export interface RestoreFlow {
  readonly places: Resource<readonly RestorePlace[]>;
  readonly readPlaces: (signal: AbortSignal) => Promise<readonly RestorePlace[]>;
  readonly step: RestoreStep;
  /** The admin's own name, for a password manager beside their password. */
  readonly adminName: string;
  /** Whether the question asks the admin's own password: never on a new server (§9.4). */
  readonly isOwnPasswordAsked: boolean;
  /** Use this backup: reads it, and asks the question with what it found. */
  readonly read: (chosen: PickerPlace, places: readonly RestorePlace[]) => void;
  /** Cancel while it reads: stops the reading. */
  readonly cancelReading: () => void;
  /** The question's Cancel: the check's copy goes, and the picker is back. */
  readonly closeQuestion: () => void;
  /** Restore. */
  readonly send: (asked: RestoreAsked) => void;
}

/** How a refusal is said: problemText's, a new server's conflict saying an account exists (§9.4). */
type RefusalText = (cause: unknown) => string;

/** Each refusal of Restore at its field, the question kept; any other said under it. */
function refusedFor(t: TFunction, cause: unknown, refusalText: RefusalText): RestoreRefused {
  if (isRefusedAt(cause, "body.ownPassword")) {
    return { ownPassword: t("restore.ownPasswordWrong") };
  }
  if (isRefusedAt(cause, "body.keysPassword")) {
    return { keysPassword: t("restore.keysWrong") };
  }
  if (cause instanceof ApiProblem && cause.code === "keysNotThisBackups") {
    return { keysPassword: refusalText(cause) };
  }
  return { other: refusalText(cause) };
}

/**
 * Restore asked (file-picker.md §9.1): the step it leads to, the wait or the question with what was
 * refused; "checkAgain" where the check's copy went and the backup is read afresh (§9.2). A sealed
 * backup with neither its password nor the tick is refused here, as the server would.
 */
async function askRestore(
  { calls, t, refusalText }: RestoreAsks,
  { asking, asked }: { readonly asking: RestoreAsking; readonly asked: RestoreAsked },
): Promise<RestoreStep | "checkAgain"> {
  const { check } = asking;
  const isKeysAsked = check.needsKeysPassword && !asked.isWithoutKeys;
  if (isKeysAsked && asked.keysPassword === "") {
    return { ...asking, refused: { keysPassword: t("restore.keysNeeded") } };
  }
  try {
    const restoreId = await calls.restore({
      checkId: check.checkId,
      ownPassword: asked.ownPassword,
      keysPassword: isKeysAsked ? asked.keysPassword : undefined,
      isWithoutKeys: check.needsKeysPassword && asked.isWithoutKeys,
    });
    return {
      kind: "waiting",
      restoreId,
      isRestartedBySelf: check.restartsBySelf,
      addressToOpen: isPageLeftBehind(check) ? check.restoredAddress : "",
    };
  } catch (cause: unknown) {
    if (cause instanceof ApiProblem && cause.code === "checkExpired") {
      return "checkAgain";
    }
    return { ...asking, isSending: false, refused: refusedFor(t, cause, refusalText) };
  }
}

/** Use this backup's check, and its Cancel: what was found asks the question; a refusal, the picker's. */
function useReading(
  { calls, refusalText }: RestoreAsks,
  setStep: (step: RestoreStep) => void,
): { readonly read: (backup: ChosenBackup) => void; readonly cancel: () => void } {
  const reading = useRef<AbortController | undefined>(undefined);
  useEffect(
    () => () => {
      reading.current?.abort();
    },
    [],
  );
  const read = (backup: ChosenBackup): void => {
    reading.current?.abort();
    const controller = new AbortController();
    reading.current = controller;
    setStep({ kind: "choosing", isReading: true });
    calls.check({ place: backup.place, name: backup.name }, controller.signal).then(
      (checked) => {
        if (!controller.signal.aborted) {
          setStep({ kind: "asking", backup, check: checked, isSending: false, refused: {} });
        }
      },
      (cause: unknown) => {
        if (!controller.signal.aborted) {
          // A backup that can't be restored: the reason, and the picker's OK alone (§9.1).
          setStep({ kind: "choosing", isReading: false, refusal: refusalText(cause) });
        }
      },
    );
  };
  const cancel = (): void => {
    reading.current?.abort();
    reading.current = undefined;
    setStep({ kind: "choosing", isReading: false });
  };
  return { read, cancel };
}

/** What the restore asks with: its calls, its words, and how a refusal is said. */
interface RestoreAsks {
  readonly calls: RestoreCalls;
  readonly t: TFunction;
  readonly refusalText: RefusalText;
}

/** The calls of an admin's restore, or, given its setup code, a new server's (§9.4). */
function useRestoreAsks(setupCode: string | undefined): RestoreAsks {
  const { t } = useTranslation();
  const { api } = useServices();
  if (setupCode === undefined) {
    return { calls: adminRestoreCalls(api), t, refusalText: (cause) => problemText(t, cause) };
  }
  return {
    calls: setupRestoreCalls(api, setupCode),
    t,
    // An account made meanwhile: none of this can go on, and the way on is to sign in.
    refusalText: (cause) => problemText(t, cause, { conflict: t("restore.accountExists") }),
  };
}

/**
 * A restore's way, from the picker to the wait (file-picker.md §9.1, §9.2): an admin's, or, given
 * the setup code typed on its first page, a new server's, by the setup's calls (§9.4).
 */
export function useRestoreFlow(setupCode?: string): RestoreFlow {
  const asks = useRestoreAsks(setupCode);
  const { t, calls } = asks;
  const { me } = useMe(calls.isOwnPasswordAsked);
  const [step, setStep] = useState<RestoreStep>({ kind: "choosing", isReading: false });
  const readPlaces = (signal?: AbortSignal): Promise<readonly RestorePlace[]> =>
    calls.files(signal);
  const [places] = useResource("restore-places", readPlaces, { isSingleUse: true });
  const reading = useReading(asks, setStep);
  return {
    places,
    readPlaces,
    step,
    adminName: me.state === "loaded" ? me.value.name : "",
    isOwnPasswordAsked: calls.isOwnPasswordAsked,
    read: (chosen, known) => {
      const backup = chosenBackup(chosen, known);
      if (backup === undefined) {
        setStep({ kind: "choosing", isReading: false, refusal: t("problem.notFound") });
        return;
      }
      reading.read(backup);
    },
    cancelReading: reading.cancel,
    closeQuestion: () => {
      if (step.kind === "asking" && !step.isSending) {
        // The copy goes now, not ten minutes on; one already gone is as good.
        void calls.cancel(step.check.checkId).catch(() => undefined);
        setStep({ kind: "choosing", isReading: false });
      }
    },
    send: (asked) => {
      if (step.kind !== "asking" || step.isSending) {
        return;
      }
      setStep({ ...step, isSending: true, refused: {} });
      void askRestore(asks, { asking: step, asked }).then((next) => {
        if (next === "checkAgain") {
          // Its copy went: checked again, the question asked afresh, as the facts may differ (§9.2).
          reading.read(step.backup);
        } else {
          setStep(next);
        }
      });
    },
  };
}

/** The question's fields, and Enter in them. */
export interface RestoreFields {
  readonly ownPassword: string;
  readonly keysPassword: string;
  readonly isWithoutKeys: boolean;
  readonly setOwnPassword: (value: string) => void;
  readonly setKeysPassword: (value: string) => void;
  readonly setIsWithoutKeys: (value: boolean) => void;
  /** Restore, with what the fields hold. */
  readonly submit: () => void;
  /**
   * Enter in a password: Restore once every field asked for holds something, else the next empty
   * one (file-picker.md §9.1).
   */
  readonly onKeyDown: (event: KeyboardEvent<HTMLInputElement>) => void;
}

/** The names of the question's two password inputs, in their order. */
export const keysPasswordName = "backups-password";
export const ownPasswordName = "password";

/**
 * The question's two passwords and the tick, for check; send is Restore. The admin's own password is
 * asked where isOwnPasswordAsked, never on a new server (file-picker.md §9.4).
 */
export function useRestoreFields(
  check: RestoreCheck,
  { send, isOwnPasswordAsked }: Pick<RestoreFlow, "send" | "isOwnPasswordAsked">,
): RestoreFields {
  const [ownPassword, setOwnPassword] = useState("");
  const [keysPassword, setKeysPassword] = useState("");
  const [isWithoutKeys, setIsWithoutKeys] = useState(false);
  const submit = (): void => {
    send({ ownPassword, keysPassword, isWithoutKeys });
  };
  const asked = [
    ...(check.needsKeysPassword && !isWithoutKeys
      ? [{ name: keysPasswordName, value: keysPassword }]
      : []),
    ...(isOwnPasswordAsked ? [{ name: ownPasswordName, value: ownPassword }] : []),
  ];
  return {
    ownPassword,
    keysPassword,
    isWithoutKeys,
    setOwnPassword,
    setKeysPassword,
    setIsWithoutKeys,
    submit,
    onKeyDown: (event) => {
      if (event.key !== "Enter") {
        return;
      }
      event.preventDefault();
      const empty = asked.find((field) => field.value === "");
      if (empty === undefined) {
        submit();
        return;
      }
      focusWithTheBrowsersRing(
        event.currentTarget.form?.querySelector<HTMLInputElement>(`input[name="${empty.name}"]`),
      );
    },
  };
}
/** How often the wait asks /health. */
const askEveryMs = 2000;
/** How long the wait goes on before it says to look at the server (file-picker.md §9.3). */
const lookAfterMs: number = 10 * 60 * 1000;

/** What the wait knows: the restore's outcome as /health said it, and whether ten minutes passed. */
export interface RestoreWaited {
  readonly outcome: RestoreOutcome | undefined;
  readonly isLong: boolean;
  /** Goes on to the server that came back: its sign-in, where every sign-in ended. */
  readonly goOn: () => void;
}

/**
 * The wait after Restore (file-picker.md §9.3): /health asked every two seconds until it names this
 * restore restored or not restored; a server down meanwhile is waited for, never "Lost the
 * connection". After ten minutes with neither, it says to look at the server.
 */
export function useRestoreWait(restoreId: string): RestoreWaited {
  const { api } = useServices();
  const [outcome, setOutcome] = useState<RestoreOutcome | undefined>(undefined);
  const [isLong, setIsLong] = useState(false);
  const isOver = outcome === "restored" || outcome === "notRestored";
  useEffect(() => {
    if (isOver) {
      return undefined;
    }
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const ask = async (): Promise<void> => {
      const asked = await api
        .GET("/health", { signal: controller.signal })
        .then(dataOrThrow)
        .catch(() => undefined);
      if (controller.signal.aborted) {
        return;
      }
      const restore = asked?.restore;
      if (restore?.restoreId === restoreId) {
        setOutcome(restore.status);
      }
      timer = setTimeout(() => void ask(), askEveryMs);
    };
    void ask();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [api, restoreId, isOver]);
  useEffect(() => {
    const timer = setTimeout(() => {
      setIsLong(true);
    }, lookAfterMs);
    return () => {
      clearTimeout(timer);
    };
  }, []);
  return {
    outcome,
    isLong: isLong && !isOver,
    goOn: () => {
      window.location.assign("/");
    },
  };
}
