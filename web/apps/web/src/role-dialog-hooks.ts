// SPDX-License-Identifier: MPL-2.0

/** The behaviour hooks of role-dialog.tsx, kept apart from its view so that another view layer can take them (D895). */

import "./people-words.ts";
import { useState } from "react";
import type { Role, RoleChange } from "./roles.ts";

/** A role's form as useDraft holds it: its fields, and how each choice changes and saves them. */
export interface RoleDraft {
  readonly name: string;
  readonly setName: (name: string) => void;
  readonly capabilities: readonly string[];
  readonly libraryIds: readonly number[];
  readonly asChange: (change: Partial<RoleChange>) => RoleChange;
  readonly saveName: () => void;
  readonly chooseCapabilities: (chosen: readonly string[]) => void;
  readonly chooseLibraries: (chosen: readonly number[]) => void;
}

/**
 * What a role's form holds: the role as it is, or empty for a new one, and what the admin changes.
 * A listed role is saved as it stands, with only what the admin changed replaced, each choice at
 * once and the name once its field is left; a new one is made by Add the role, all at once.
 */
export function useDraft(role: Role | undefined, onSave: (change: RoleChange) => void): RoleDraft {
  const [name, setName] = useState(role?.name ?? "");
  const [capabilities, setCapabilities] = useState<readonly string[]>(role?.capabilities ?? []);
  const [libraryIds, setLibraryIds] = useState<readonly number[]>(
    (role?.libraries ?? []).map((library) => library.libraryId),
  );
  const asChange = (change: Partial<RoleChange>): RoleChange => ({
    name,
    capabilities: [...capabilities],
    libraries: libraryIds.map((libraryId) => ({ libraryId })),
    ...change,
  });
  const saveNow = (change: Partial<RoleChange>): void => {
    if (role !== undefined) {
      onSave(asChange({ name: role.name, ...change }));
    }
  };
  return {
    name,
    setName,
    capabilities,
    libraryIds,
    asChange,
    saveName: (): void => {
      if (role !== undefined && name !== role.name && name !== "") {
        saveNow({ name });
      }
    },
    chooseCapabilities: (chosen: readonly string[]): void => {
      setCapabilities(chosen);
      saveNow({ capabilities: [...chosen] });
    },
    chooseLibraries: (chosen: readonly number[]): void => {
      setLibraryIds(chosen);
      saveNow({ libraries: chosen.map((libraryId) => ({ libraryId })) });
    },
  };
}
