// SPDX-License-Identifier: MPL-2.0

/**
 * The files the picker lists where a library folder is chosen, added or moved: its videos, the files
 * a scan reads (D884 §7). One array, so the picker's hosts stay the same. A module of its own, so the
 * new-library page does not load the library management page to read it (home-imports.test.ts).
 */
export const libraryFileKinds = ["video"] as const;
