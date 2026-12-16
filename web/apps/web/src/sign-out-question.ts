// SPDX-License-Identifier: MPL-2.0

import type { TFunction } from "i18next";

/**
 * The question Sign out asks before it signs anyone out (the owner, 2026-10-30: "Selecting 'sign
 * out' should open a confirmation"), said once for both that ask it (page-duplications.test.ts): the
 * shell's, asked from Switch user or sign out, and the page a client that did not start shows,
 * which has no shell to ask it. Plain, for signing out loses nothing. Each names its confirm's
 * action where it draws it, which is where the list of dangerous actions reads it
 * (dangerous-actions.test.ts).
 */
export function signOutQuestion(t: TFunction): {
  readonly question: string;
  readonly consequence: string;
  readonly isHarmless: true;
} {
  return {
    question: t("nav.signOutAsked"),
    consequence: t("nav.signOutConsequence"),
    isHarmless: true,
  };
}
