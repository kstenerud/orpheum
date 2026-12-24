// SPDX-License-Identifier: MPL-2.0

import "./gallery-words.ts";

import type { components } from "@orpheum/sdk/gen/api";
import type { JSX } from "react";
import { useTranslation } from "react-i18next";

import { RootStates } from "./library-root-states.tsx";

type Root = components["schemas"]["RootBody"];

/** A fixed moment, so the gallery draws the same words each time. */
const since = Date.UTC(2026, 9, 11, 10, 45);

const folder: Root = {
  nodeName: "nas",
  rootPath: "/tank/media/films",
  lastScanOutcome: "complete",
  missingMountPaths: [],
  nodeUid: 1000,
  nodeGid: 100,
};

/** The states, each a folder as a library's page draws it beneath its line (D832 §4, §5). */
const states: readonly { readonly key: string; readonly root: Root }[] = [
  {
    key: "gallery.folderOffline",
    root: {
      ...folder,
      offline: [
        { offlineAtMs: since },
        { mountPath: "/tank/media/films/disk2", offlineAtMs: since },
      ],
    },
  },
  {
    key: "gallery.folderWaiting",
    root: {
      ...folder,
      lastScanOutcome: "withheld",
      withheldReason: "the scan would remove 12 of the folder's 95 files",
      waiting: {
        waitingAtMs: since,
        fileCount: 12,
        firstPaths: ["/tank/media/films/a.mkv", "/tank/media/films/b.mkv"],
      },
    },
  },
  {
    key: "gallery.folderUnread",
    root: {
      ...folder,
      lastScanOutcome: "unreadable",
      unread: [
        {
          path: "/tank/media/films/c.mkv",
          code: "permissionDenied",
          foundAtMs: since,
          errorDetail: {
            text: "open c.mkv: permission denied",
            ownerUid: 0,
            groupGid: 0,
            modeText: "-rw-------",
            occurrenceCount: 1,
          },
        },
        {
          path: "/tank/media/films/d.mkv",
          code: "probeFailed",
          foundAtMs: since,
          errorDetail: {
            text: "Invalid data found",
            ownerUid: 1000,
            groupGid: 100,
            modeText: "-rw-r--r--",
            occurrenceCount: 2,
          },
        },
      ],
    },
  },
];

/** A library folder's rare states, with fixed values: offline, held-back removals, unread files. */
export function GalleryFolderStates(): JSX.Element {
  const { t } = useTranslation();
  return (
    <section aria-labelledby="gallery-folder-states">
      <h2 id="gallery-folder-states">{t("gallery.folderStates")}</h2>
      {states.map((state) => (
        <div key={state.key} className="ui-gallery__notes">
          <h3>{t(state.key)}</h3>
          <RootStates root={state.root} onApproveRemovals={() => undefined} />
        </div>
      ))}
    </section>
  );
}
