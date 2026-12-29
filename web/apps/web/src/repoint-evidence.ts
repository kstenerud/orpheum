// SPDX-License-Identifier: MPL-2.0

/**
 * Whether a folder is where a moved one went (file-picker.md §5): its likeness to the folder that
 * moved (GET /nodes/{name}/folders/likeness) and the move's dry run (POST /repoints/preview, D429 §2),
 * the evidence the file picker shows on the folder open, and the dry run asked again when the folder
 * is used. What would be refused is the dry run's to say, never worked out here.
 */

import "./libraries-words.ts";

import type { Api } from "@orpheum/sdk/client";
import type { components } from "@orpheum/sdk/gen/api";
import type { TFunction } from "i18next";
import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";

import type { Evidence, EvidenceOf } from "./file-picker-evidence.ts";
import type { PickerPlace } from "./file-picker-path.ts";
import { idempotent, newIdempotencyKey } from "./idempotent.ts";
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

/**
 * The refusals that mean the folder open can't be used (file-picker.md §5). scanInProgress passes,
 * said with the button kept; targetNotReadable is already the list's state.
 */
const refusingOnSight: ReadonlySet<string> = new Set([
  "sameFolder",
  "nothingToMove",
  "targetHoldsKnown",
  "libraryWouldNest",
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

/**
 * The evidence for the folder at move.to: refused where the dry run refuses it on sight, else how many of
 * the names known in the folder that moved are there, half or more good, a quarter unsure, fewer
 * doubtful, none known no evidence; a folder inside or above holding more is offered. A scan under
 * way is said, and leaves the button. library is what the words call the folder that moved: its
 * library's name, or its last name where there is none.
 */
function repointEvidence(
  t: TFunction,
  move: Move & { readonly library: string },
  answers: { readonly likeness: Likeness | undefined; readonly report: RepointReport },
): Evidence {
  const refusals = answers.report.refusals ?? [];
  const refused = refusals.find((refusal) => refusingOnSight.has(refusal));
  if (refused !== undefined) {
    return { confidence: "refused", words: refusalText(t, refused) };
  }
  const scan = refusals.includes("scanInProgress") ? ` ${refusalText(t, "scanInProgress")}` : "";
  const { likeness } = answers;
  if (likeness === undefined || likeness.knownCount === 0) {
    return { confidence: "none", words: scan.trim() };
  }
  const known = likeness.knownCount;
  const matched = likeness.matchCount;
  const nearer = nearerOf(t, move.to, likeness);
  const given = { library: move.library, folder: lastName(move.from.path), known, matched };
  if (matched * 2 >= known) {
    return { confidence: "good", words: t("libraries.repointLooksLike", given) + scan, nearer };
  }
  if (matched * 4 >= known) {
    return {
      confidence: "unsure",
      words: t("libraries.repointLooksLikePart", given) + scan,
      nearer,
    };
  }
  const doubtful =
    matched === 0 ? "libraries.repointProbablyNot" : "libraries.repointProbablyNotSome";
  return { confidence: "doubtful", words: t(doubtful, given) + scan, nearer };
}

/** The folder inside or above holding more of the names than the one open, the more of the two. */
function nearerOf(t: TFunction, to: Place, likeness: Likeness): Evidence["nearer"] {
  const best = nearerMatch(likeness);
  if (best === undefined || best.match.matchCount <= likeness.matchCount) {
    return undefined;
  }
  return {
    place: { hostName: to.nodeName, path: best.match.path },
    words: t(best.key, {
      folder: lastName(best.match.path),
      matched: best.match.matchCount,
      known: likeness.knownCount,
    }),
  };
}

/** Of the folders inside and above, the one holding more of the names, and the words for it. */
function nearerMatch(
  likeness: Likeness,
): { readonly match: NonNullable<Likeness["inside"]>; readonly key: string } | undefined {
  const { inside, above } = likeness;
  if (inside !== undefined && (above === undefined || inside.matchCount >= above.matchCount)) {
    return { match: inside, key: "libraries.repointInside" };
  }
  return above === undefined ? undefined : { match: above, key: "libraries.repointAbove" };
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
