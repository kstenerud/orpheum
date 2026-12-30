// SPDX-License-Identifier: MPL-2.0

/** What users.tsx and the behaviour hooks of other views share, kept apart from its view so that another view layer can take it (D895). */

import "./people-words.ts";
import type { components } from "@orpheum/sdk/gen/api";

/** What the admin last issued, to pass on: a person's link or a device's code. */
export interface IssuedInvitation {
  readonly name: string;
  readonly invitation: components["schemas"]["IssuedSecretBody"];
  /** A registered person's reset password link (D466), headed as one. */
  readonly isReset?: boolean;
}
