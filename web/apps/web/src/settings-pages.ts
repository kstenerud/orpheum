// SPDX-License-Identifier: MPL-2.0

/**
 * Settings' pages (D836): the short page at /settings and Advanced settings at /settings/advanced,
 * each landing on a setting a `?setting=` names. The addresses of the pages before them, a section's
 * at /settings/<section> and the keys' at /settings/keys, still lead somewhere: a section's to
 * Advanced settings, the keys' to the short page, whose Services holds them. Shell-safe: no words,
 * no parts, so the router reads it.
 */

import type { components } from "@orpheum/sdk/gen/api";

/** The part of Settings a setting is listed in. */
export type SettingsSection = components["schemas"]["SettingBody"]["section"];

/** The sections in the server's order (settings.Sections), which a test holds to the API document's. */
export const sectionOrder: readonly SettingsSection[] = [
  "general",
  "accounts",
  "libraries",
  "metadata",
  "playback",
  "slowLinks",
  "upload",
  "together",
  "nodes",
  "jobs",
  "remoteAccess",
  "backups",
  "diagnostics",
];

/** A section's part of its old address: its name, its words joined by "-" (slowLinks, slow-links). */
export function settingsSectionPath(section: SettingsSection): string {
  return section.replaceAll(/[A-Z]/gu, (letter) => `-${letter.toLowerCase()}`);
}
