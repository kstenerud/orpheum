// SPDX-License-Identifier: MPL-2.0

import "./ui-gallery.css";
import "./gallery-words.ts";

import type { JSX } from "react";
import { useTranslation } from "react-i18next";

import type { Backups } from "./backups.ts";
import { BackupsView } from "./update-backups.tsx";

/** Fixed times, so each drawing is the same: 2026-10-03 and a week before it. */
const madeAtMs = 1_790_000_000_000;
const weekMs = 7 * 24 * 60 * 60 * 1000;

const listed: Backups = {
  directory: "/srv/orpheum/backups",
  backups: [
    { name: "backup-20261003T120000Z.tar.gz", sizeBytes: 2_500_000, madeAtMs },
    { name: "backup-20260926T120000Z.tar.gz", sizeBytes: 2_400_000, madeAtMs: madeAtMs - weekMs },
  ],
  lastBackupAtMs: madeAtMs,
  isKeysPasswordSet: false,
};

const ignore = (): void => undefined;

/** A request for a backup at rest. */
const idle = { isBusy: false, problem: undefined, isAsked: false } as const;

/**
 * The Backups part of Updates and backups (D835 §3, K47) in its rarer states, drawn by its own view
 * with fixed values: a copy that could not be written; the newest backup old, one asked for; no
 * backup yet, a request refused.
 */
export function GalleryBackups(): JSX.Element {
  const { t } = useTranslation();
  return (
    <section aria-labelledby="gallery-backups">
      <h2 id="gallery-backups">{t("gallery.backups.title")}</h2>
      <h3>{t("gallery.backups.copyFailed")}</h3>
      <BackupsView
        backups={{
          ...listed,
          copiesDirectory: "/backups",
          lastCopyFailure: t("gallery.backups.reason"),
        }}
        isOld={false}
        isArrival={false}
        request={idle}
        onBackUp={ignore}
        onMove={ignore}
        onRestore={ignore}
        settings={null}
        keysPassword={null}
      />
      <h3>{t("gallery.backups.old")}</h3>
      <BackupsView
        backups={listed}
        isOld
        isArrival={false}
        request={{ ...idle, isAsked: true }}
        onBackUp={ignore}
        onMove={ignore}
        onRestore={ignore}
        settings={null}
        keysPassword={null}
      />
      <h3>{t("gallery.backups.none")}</h3>
      <BackupsView
        backups={{ directory: listed.directory, backups: [], isKeysPasswordSet: false }}
        isOld={false}
        isArrival={false}
        request={{ ...idle, problem: t("gallery.backups.refusal") }}
        onBackUp={ignore}
        onMove={ignore}
        onRestore={ignore}
        settings={null}
        keysPassword={null}
      />
    </section>
  );
}
