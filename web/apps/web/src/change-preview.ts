// SPDX-License-Identifier: MPL-2.0

/**
 * What a change to the libraries' folders would do, asked of the server before it is made (D671 §6):
 * making a library, adding a folder, removing one, giving one to another library, and deleting a
 * library. A preview changes nothing; what it warns of — videos leaving or joining a library, people
 * reaching videos they did not, videos filed anew as another kind, a folder inside one title's — is
 * said in the page's confirm, and the admin goes on or cancels: a warning never refuses the change.
 * Where nothing moves, the change is made at once, as before.
 */

import "./libraries-words.ts";

import type { components } from "@orpheum/sdk/gen/api";
import type { TFunction } from "i18next";

/** What a change would do, as the server's preview answers it. */
export type ChangePreview = components["schemas"]["ChangePreviewOutputBody"];

/** One library's part of a change. */
type LibraryChange = components["schemas"]["LibraryChangeBody"];

/**
 * One line of what a change would do, and whether it is warned of loudly: people reaching videos they
 * did not, videos changing kind and a folder inside one title's are (D671 §6); videos only changing
 * library are said plainly.
 */
export interface ChangeWarning {
  readonly text: string;
  readonly isLoud: boolean;
}

/**
 * A change whose preview is its own confirm, held whatever the preview says: a folder's retiring,
 * which cannot be undone, so asks first even where nothing moves to another library (ui.md rule 8;
 * the owner, 2026-12-11: the preview is the confirmation, the second dialog is dropped).
 */
export type AskedChange = "retire";

/** A change held for the admin's answer: what it would do, and making it. */
export interface WarnedChange {
  readonly warnings: readonly ChangeWarning[];
  readonly go: () => void;
  /** The change whose own confirm asks it; absent where the change confirm asks. */
  readonly asked?: AskedChange;
}

/**
 * Whether the preview has anything to warn of: a library losing videos, a library people reach
 * gaining some, videos changing kind, or the folder inside one title's. A library only gaining what
 * no other listed, as a new folder's, is no news.
 */
function isWorthSaying(preview: ChangePreview): boolean {
  return (
    (preview.libraries ?? []).some((change) => change.losesCount > 0) ||
    preview.gainsReach ||
    preview.changesKindCount > 0 ||
    preview.isInsideOneTitle
  );
}

/** A library's lines: the videos leaving it, and those joining it, loudly where people reach it. */
function libraryLines(t: TFunction, change: LibraryChange): ChangeWarning[] {
  const library = change.libraryName;
  const lines: ChangeWarning[] = [];
  if (change.losesCount > 0) {
    lines.push({
      text: t("libraries.changeLeaves", { count: change.losesCount, library }),
      isLoud: false,
    });
  }
  if (change.gainsCount > 0) {
    lines.push(
      change.gainsReach
        ? {
            text: t("libraries.changeJoinsReached", { count: change.gainsCount, library }),
            isLoud: true,
          }
        : {
            text: t("libraries.changeJoins", { count: change.gainsCount, library }),
            isLoud: false,
          },
    );
  }
  return lines;
}

/** What the preview warns of, line by line; none where nothing moves between libraries. */
export function changeWarnings(t: TFunction, preview: ChangePreview): readonly ChangeWarning[] {
  if (!isWorthSaying(preview)) {
    return [];
  }
  const lines = (preview.libraries ?? []).flatMap((change) => libraryLines(t, change));
  if (preview.changesKindCount > 0) {
    lines.push({
      text: t("libraries.changeKind", { count: preview.changesKindCount }),
      isLoud: true,
    });
  }
  if (preview.isInsideOneTitle) {
    lines.push({ text: t("libraries.changeInsideOneTitle"), isLoud: true });
  }
  return lines;
}

/**
 * A change asked through its preview: made at once where the preview warns of nothing, else held,
 * with what it would do, for the admin's answer; a change that is always asked (isAlwaysHeld) is
 * held either way. The preview's failure is the change's.
 */
export async function makeOrHold(
  t: TFunction,
  change: {
    readonly preview: () => Promise<ChangePreview>;
    readonly make: () => Promise<void>;
    readonly hold: (warnings: readonly ChangeWarning[]) => void;
    readonly isAlwaysHeld?: boolean;
  },
): Promise<void> {
  const warnings = changeWarnings(t, await change.preview());
  if (warnings.length === 0 && change.isAlwaysHeld !== true) {
    await change.make();
    return;
  }
  change.hold(warnings);
}
