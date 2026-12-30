// SPDX-License-Identifier: MPL-2.0

/** What file-picker-parts.tsx and the behaviour hooks of other views share, kept apart from its view so that another view layer can take it (D895). */

import "./file-picker-words.ts";
import type { FocusEvent } from "react";

/** What the path field shows and does: the path-field half of the picker's PathDraft. */
export interface PathFieldDraft {
  readonly text: string;
  readonly edit: (text: string) => void;
  /** Enter: the typed path opened. */
  readonly submit: () => void;
  /** Tab: the typed path completed, where it can be. */
  readonly tab: () => void;
  readonly leave: (event: FocusEvent) => void;
}
