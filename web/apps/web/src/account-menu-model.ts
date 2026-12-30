// SPDX-License-Identifier: MPL-2.0

/** What account-menu.tsx and the behaviour hooks of other views share, kept apart from its view so that another view layer can take it (D895). */

/** What the rows of the person's own do that is no page: each asked of the shell, which answers. */
export interface AccountActions {
  readonly onSignOutAsked: () => void;
  readonly onReportProblem: () => void;
}
