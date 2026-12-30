// SPDX-License-Identifier: MPL-2.0

import type { RestoreBackup as RestoreBackupComponent } from "./restore-backup.tsx";
import { preloadableScreen, type ScreenOf } from "./screen-load.tsx";
import { resetOnEachTestMount } from "./screen-code-load.ts";

/**
 * Restore a backup (restore-backup.tsx), in a chunk of its own with the file picker, as the picker's is
 * (file-picker-code.tsx): Updates and backups does not carry its code until Restore a backup… is
 * pointed at, focused or pressed.
 *
 * Its wrapper is `let`, not `const`, for resetRestoreForTests, as the picker's is.
 */
const loadRestore = async (): Promise<{ default: typeof RestoreBackupComponent }> => ({
  default: (await import("./restore-backup.tsx")).RestoreBackup,
});

let restore = preloadableScreen("restore", loadRestore);
/** Restore a backup (restore-backup.tsx). */
export let RestoreBackup: ScreenOf<typeof RestoreBackupComponent> = restore.component;

/** Loads the restore's code ahead, once per page load; a failure is left to the press. */
export async function preloadRestore(): Promise<void> {
  await restore.preload();
}

/** Test-only: a fresh, unloaded wrapper, as resetFilePickerForTests gives the picker. */
function resetRestoreForTests(): void {
  restore = preloadableScreen("restore", loadRestore);
  RestoreBackup = restore.component;
}
resetOnEachTestMount(resetRestoreForTests);
