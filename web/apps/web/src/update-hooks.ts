// SPDX-License-Identifier: MPL-2.0

/** The behaviour hooks of update.tsx, kept apart from its view so that another view layer can take them (D895). */

import { type Context, createContext, use } from "react";
import { useOwnUpdateRead, type Update, type UpdateRead } from "./update-read.ts";
import type { Resource } from "./use-resource.ts";

/** The update state the shell reads for an admin and keeps current, and how to read it again now. */
export const SharedUpdateContext: Context<UpdateRead | undefined> = createContext<
  UpdateRead | undefined
>(undefined);

/**
 * What the server knows of an update, for an admin: the shell's (UpdateProvider) within it, else
 * read once; nothing is asked for anyone else, whom the server would refuse.
 */
export function useUpdate(isAdmin: boolean): Resource<Update | undefined> {
  const shared = use(SharedUpdateContext);
  const update = useOwnUpdateRead(isAdmin && shared === undefined);
  if (!isAdmin) {
    return update;
  }
  return shared?.update ?? update;
}

/** Has the shell read the update state again now, as after Check now; nothing outside a shell. */
export function useReadUpdateAgain(): () => void {
  return use(SharedUpdateContext)?.readAgain ?? noReadAgain;
}

const noReadAgain = (): void => undefined;
