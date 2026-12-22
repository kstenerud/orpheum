// SPDX-License-Identifier: MPL-2.0

import type { components } from "@orpheum/sdk/gen/api";

/**
 * Whether a copy of this server was refused, or this one was (D437 §4), or a copy of an old key
 * changed the key (D618 §3): for the status tray's sign and the Needs attention page, kept apart from
 * the page so the tray loads none of it.
 */
export function hasCopyWarning(value: components["schemas"]["NeedsAttentionBody"]): boolean {
  return value.copyRefusedAtMs > 0 || value.stoodAsideAtMs > 0 || value.rekeyEquivocatedAtMs > 0;
}
