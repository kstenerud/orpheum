// SPDX-License-Identifier: MPL-2.0

/**
 * What the signed-in device may do, as the core lists it in GET /me's rights (D871 §12): browse the
 * library, sign out, administer. The web draws what the list allows and decides from it alone, never
 * from whether the person is an admin, a guest or a host: a guest in a Watch Together session has
 * browsing masked out, on each of their devices, until the session ends for them, and an admin away
 * from home administers only where the server lets them.
 */

import type { Me } from "./signed-in-me.ts";
import type { Resource } from "./use-resource.ts";

/** One right the core lists. */
export type Right = Me["rights"][number];

/** Whether me, once read, lists right; undefined until it is read. */
export function hasRightOf(me: Resource<Me>, right: Right): boolean | undefined {
  return me.state === "loaded" ? me.value.rights.includes(right) : undefined;
}
