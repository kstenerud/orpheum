// SPDX-License-Identifier: MPL-2.0

import type { FilePicker as FilePickerComponent } from "./file-picker.tsx";
import { preloadableScreen, type ScreenOf } from "./screen-load.tsx";
import { resetOnEachTestMount } from "./screen-code-load.ts";

/**
 * The file picker (plans/file-picker.md), in a chunk of its own, as the session sheet is
 * (start-dialog-code.tsx), shown in a LaterScreen: the pages that open it, a library's and the
 * Add a folder dialog, do not carry its code until a person first opens it. Its code is
 * loaded ahead as the button is pointed at or focused (FilePickerOpener), so a press mostly opens
 * it at once.
 *
 * The picker's is `let`, not `const`, for resetFilePickerForTests, as later-screens.tsx's are.
 */
const loadFilePicker = async (): Promise<{ default: typeof FilePickerComponent }> => ({
  default: (await import("./file-picker.tsx")).FilePicker,
});

let filePicker = preloadableScreen("file-picker", loadFilePicker);
/** The file picker (file-picker.tsx). */
export let FilePicker: ScreenOf<typeof FilePickerComponent> = filePicker.component;

/** Loads the picker's code ahead, once per page load; a failure is left to the press. */
export async function preloadFilePicker(): Promise<void> {
  await filePicker.preload();
}

/**
 * Test-only: gives the picker a fresh, unloaded wrapper, as resetLazyScreensForTests does the
 * screens (later-screens.tsx). Never called by runtime code.
 */
function resetFilePickerForTests(): void {
  filePicker = preloadableScreen("file-picker", loadFilePicker);
  FilePicker = filePicker.component;
}
resetOnEachTestMount(resetFilePickerForTests);
