// SPDX-License-Identifier: MPL-2.0

/**
 * Whether a folder is where a moved one went (file-picker.md §5): its likeness to the folder that
 * moved (GET /nodes/{name}/folders/likeness) and the move's dry run (POST /repoints/preview, D429 §2),
 * the evidence the file picker shows on the folder open, and the dry run asked again when the folder
 * is used. The evidence never refuses a folder (D887 §2): what would be refused is the dry run's to
 * say, on Use, never worked out here.
 */

import "./libraries-words.ts";

import type { Api } from "@orpheum/sdk/client";
import type { components } from "@orpheum/sdk/gen/api";
import type { TFunction } from "i18next";
import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";

import type { Evidence, EvidenceOf } from "./file-picker-evidence.ts";
import type { PickerPlace } from "./file-picker-path.ts";
import { idempotent, newIdempotencyKey } from "@orpheum/sdk/idempotent";
import { isAtOrInside } from "./folder-nesting.ts";
import type { Place } from "./node-folders.ts";
import { dataOrThrow, problemText } from "./problem.ts";
import { useServices } from "./services.ts";

/** A repoint's dry run, as the server answers it: what would move, and why it would be refused. */
export type RepointReport = components["schemas"]["RepointPreviewOutputBody"];

/** The move asked about: the folder chosen and the dry run's report of moving there. */
export interface RepointAsked {
  readonly to: Place;
  readonly report: RepointReport;
}

/** A folder's likeness to the one that moved, as the server answers it. */
type Likeness = components["schemas"]["FolderLikenessBody"];

/**
 * The words for each reason the dry run gives that a move is refused (repoint-library.md, "The spec");
 * a reason this client does not know gets general words. sameFolder is said alone: the picker often
 * opens at the lost folder itself, back again (file-picker.md §5).
 */
const refusalKeys: ReadonlyMap<string, string> = new Map([
  ["nothingToMove", "libraries.repointRefusedNothingToMove"],
  ["targetNotReadable", "libraries.repointRefusedTargetNotReadable"],
  ["targetHoldsKnown", "libraries.repointRefusedTargetHoldsKnown"],
  ["libraryWouldNest", "libraries.repointRefusedLibraryWouldNest"],
  ["scanInProgress", "libraries.repointRefusedScanInProgress"],
]);

/** Why the move is refused for one reason, in its own words. */
function refusalText(t: TFunction, refusal: string): string {
  if (refusal === "sameFolder") {
    return t("libraries.repointHereAgain");
  }
  return `${t("libraries.repointRefused")} ${t(refusalKeys.get(refusal) ?? "libraries.repointRefusedOther")}`;
}

/**
 * Why the dry run refuses the move, for the picker's requestor (D884 §1): each reason in its own
 * words, and what is already known at the new folder; undefined where it refuses nothing.
 */
function repointRefusal(t: TFunction, report: RepointReport): string | undefined {
  const refusals = report.refusals ?? [];
  if (refusals.length === 0) {
    return undefined;
  }
  const conflicts =
    report.conflictCount === 0
      ? []
      : [
          t("libraries.repointConflicts", { count: report.conflictCount }),
          (report.conflictExamples ?? []).join(", "),
        ];
  return [...refusals.map((refusal) => refusalText(t, refusal)), ...conflicts]
    .filter((text) => text !== "")
    .join(" ");
}

/** The folder's last name, what the evidence calls the folder that moved: "films". */
function lastName(path: string): string {
  const name = path.slice(path.lastIndexOf("/") + 1);
  return name === "" ? path : name;
}

/** A move asked about: the folder that moved, from, and the folder chosen for it, to. */
interface Move {
  readonly from: Place;
  readonly to: Place;
}

/** Whether to is the folder that moved itself: choosing it changes nothing (D887 §2, §5). */
export function isSameFolder(from: Place, to: Place): boolean {
  return from.nodeName === to.nodeName && from.path === to.path;
}

/** Whether to is a folder above the one that moved, on its machine (D887 §5). */
export function isAbove(from: Place, to: Place): boolean {
  return from.nodeName === to.nodeName && from.path !== to.path && isAtOrInside(from.path, to.path);
}

/**
 * The evidence for the folder at move.to, never a refusal (D887 §2): the folder that moved, or one
 * above it, says what choosing it would do in a note; any other says how many of the names known in
 * the folder that moved are there, half or more good, a quarter unsure, fewer a note that it is
 * probably not the right folder, none known no evidence; and a note where the folder above holds more
 * (D887 §4). A scan under way is said. library is what the words call the folder that moved: its
 * library's name, or its last name where there is none.
 */
function repointEvidence(
  t: TFunction,
  move: Move & { readonly library: string },
  answers: { readonly likeness: Likeness | undefined; readonly report: RepointReport },
): Evidence {
  const refusals = answers.report.refusals ?? [];
  const scan = refusals.includes("scanInProgress") ? refusalText(t, "scanInProgress") : "";
  const folder = lastName(move.from.path);
  if (isAbove(move.from, move.to)) {
    return {
      confidence: "unsure",
      words: scan,
      notes: [t("libraries.repointParentNote", { folder })],
    };
  }
  const { likeness } = answers;
  if (likeness === undefined || likeness.knownCount === 0) {
    return { confidence: "none", words: scan };
  }
  const known = likeness.knownCount;
  const matched = likeness.matchCount;
  const given = { library: move.library, folder, known, matched };
  const above = aboveNote(t, folder, likeness);
  const spaced = scan === "" ? "" : ` ${scan}`;
  if (matched * 2 >= known) {
    return {
      confidence: "good",
      words: t("libraries.repointLooksLike", given) + spaced,
      notes: above,
    };
  }
  if (matched * 4 >= known) {
    return {
      confidence: "unsure",
      words: t("libraries.repointLooksLikePart", given) + spaced,
      notes: above,
    };
  }
  return {
    confidence: "doubtful",
    words: scan,
    notes: [t("libraries.repointProbablyNotNote", given), ...above],
  };
}

/**
 * The note that the folder above the one open holds more of the names known in folder than it does,
 * where it does (D887 §4); none where it does not.
 */
function aboveNote(t: TFunction, folder: string, likeness: Likeness): string[] {
  const { above } = likeness;
  if (above === undefined || above.matchCount <= likeness.matchCount) {
    return [];
  }
  return [
    t("libraries.repointAboveNote", {
      folder,
      matched: above.matchCount,
      known: likeness.knownCount,
    }),
  ];
}

/**
 * What the move's question says of the folder chosen, from the dry run's likeness: how many of the
 * names known are there (file-picker.md §5); nothing where none is known.
 */
export function likenessSentence(t: TFunction, report: RepointReport): string | undefined {
  const { likeness } = report;
  if (likeness.knownCount === 0) {
    return undefined;
  }
  return likeness.matchCount === 0
    ? t("libraries.repointNoNamesThere", { known: likeness.knownCount })
    : t("libraries.repointNamesThere", {
        matched: likeness.matchCount,
        known: likeness.knownCount,
      });
}

/** Asks the server how alike the folder at move.to is to move.from. */
async function likenessOf(api: Api, move: Move, signal: AbortSignal): Promise<Likeness> {
  const { from, to } = move;
  return dataOrThrow(
    await api.GET("/nodes/{name}/folders/likeness", {
      params: {
        path: { name: to.nodeName },
        query: { path: to.path, fromNodeName: from.nodeName, fromPath: from.path },
      },
      signal,
    }),
  );
}

/**
 * Asks the server what saying move.from moved to move.to would do, changing nothing (D429 §2), keyed
 * as every click's request is (D244 §4).
 */
async function previewRepoint(api: Api, move: Move, signal?: AbortSignal): Promise<RepointReport> {
  const { from, to } = move;
  return dataOrThrow(
    await api.POST("/repoints/preview", {
      ...idempotent(newIdempotencyKey()),
      body: {
        nodeName: from.nodeName,
        path: from.path,
        newNodeName: to.nodeName,
        newPath: to.path,
      },
      ...(signal === undefined ? {} : { signal }),
    }),
  );
}

/**
 * The file picker's evidence for where from moved: its likeness and the dry run, asked together. A
 * likeness that fails leaves the dry run's refusal to say; a dry run that fails shows none. The same
 * function while from and the words stay, so the picker asks once per folder.
 */
export function useRepointEvidence(from: Place, libraryName: string | undefined): EvidenceOf {
  const { t } = useTranslation();
  const { api } = useServices();
  const { nodeName, path } = from;
  return useCallback(
    async (picked, signal) => {
      const move = {
        from: { nodeName, path },
        to: { nodeName: picked.hostName, path: picked.path },
      };
      if (isSameFolder(move.from, move.to)) {
        return { confidence: "unsure", words: "", notes: [t("libraries.repointOriginalNote")] };
      }
      const [likeness, report] = await Promise.all([
        likenessOf(api, move, signal).catch(() => undefined),
        previewRepoint(api, move, signal),
      ]);
      return repointEvidence(
        t,
        { ...move, library: libraryName ?? lastName(path) },
        { likeness, report },
      );
    },
    [api, t, nodeName, path, libraryName],
  );
}

/**
 * The dry run asked on the picker's Use: busy while it runs; its refusal, or its failure, the
 * picker's refusal; otherwise the move asked about, which forget drops to go back to the picker.
 */
export function useRepointDryRun(from: Place): {
  readonly isBusy: boolean;
  readonly refusal: string | undefined;
  readonly asked: RepointAsked | undefined;
  readonly askDryRun: (picked: PickerPlace) => void;
  readonly forget: () => void;
} {
  const { t } = useTranslation();
  const { api } = useServices();
  const [isBusy, setIsBusy] = useState(false);
  const [refusal, setRefusal] = useState<string | undefined>(undefined);
  const [asked, setAsked] = useState<RepointAsked | undefined>(undefined);
  const askDryRun = (picked: PickerPlace): void => {
    const to = { nodeName: picked.hostName, path: picked.path };
    setIsBusy(true);
    setRefusal(undefined);
    previewRepoint(api, { from, to }).then(
      (report) => {
        setIsBusy(false);
        const refused = repointRefusal(t, report);
        if (refused === undefined) {
          setAsked({ to, report });
        } else {
          setRefusal(refused);
        }
      },
      (cause: unknown) => {
        setIsBusy(false);
        setRefusal(problemText(t, cause));
      },
    );
  };
  const forget = (): void => {
    setAsked(undefined);
  };
  return { isBusy, refusal, asked, askDryRun, forget };
}
