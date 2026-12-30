// SPDX-License-Identifier: MPL-2.0

/** What route-chooser.tsx and the behaviour hooks of other views share, kept apart from its view so that another view layer can take it (D895). */

import type { ReactNode } from "react";

/**
 * One choice among several that changes a page's view in place, kept by the page, not its address:
 * the Films and Series pages' sort, a library's files' filing.
 */
export interface ActionChoice {
  readonly key: string;
  readonly label: string;
  /** A mark drawn before the label: a sort's arrow. */
  readonly mark?: ReactNode;
  /** The choice as a screen reader says it, where the mark says part of it. */
  readonly spoken?: string;
  readonly isCurrent: boolean;
  readonly onChoose: () => void;
}
