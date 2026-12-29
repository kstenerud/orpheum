// SPDX-License-Identifier: MPL-2.0

import "./gallery-words.ts";

import type { JSX } from "react";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";

import type { SearchedHost } from "./file-picker-finding.ts";
import { BrowseFolder, type BrowseRow, type BrowseShown } from "./library-folders-view.tsx";

/** What the gallery's Browse searches: nothing, kept the same list from drawing to drawing. */
const noHosts: readonly SearchedHost[] = [];

/**
 * Browse's states (D539 §1, file-picker.md §12), each drawn as a library's Folders view draws it:
 * the folder read, an empty folder, a folder of folders and videos, and a folder it cannot read.
 */
export function GalleryFileBrowser(): JSX.Element {
  const { t } = useTranslation();
  return (
    <section aria-labelledby="gallery-file-browser">
      <h2 id="gallery-file-browser">{t("gallery.fileBrowser")}</h2>
      {statesOf(t).map((state) => (
        <div key={state.key} className="ui-gallery__notes">
          <h3>{t(state.key)}</h3>
          <BrowseFolder
            folder="media"
            here="media"
            shown={state.shown}
            onUp={() => undefined}
            onOpenFolder={() => undefined}
            searchHosts={noHosts}
          />
        </div>
      ))}
    </section>
  );
}

/** The rows of the gallery's folder: a folder and its count, a video, its title and how far in. */
function rowsOf(t: TFunction): BrowseRow[] {
  return [
    {
      key: "folder:media/Summer",
      kind: "folder",
      name: t("gallery.fileBrowserFolder"),
      details: t("fileBrowser.videos", { count: 12 }),
      onOpen: () => undefined,
    },
    {
      key: "video:1",
      kind: "video",
      name: "picnic.mp4",
      under: "Picnic (2024)",
      details: t("title.runtime", { minutes: 10 }),
      percent: 25,
      onOpen: () => undefined,
      more: [{ key: "start", label: t("fileBrowser.playFromStart"), onChoose: () => undefined }],
    },
  ];
}

/** Each state the gallery shows, by its heading's key. */
function statesOf(t: TFunction): readonly { readonly key: string; readonly shown: BrowseShown }[] {
  const empty = { kind: "empty", text: t("fileBrowser.noVideos", { folder: "media" }) } as const;
  return [
    { key: "gallery.fileBrowserLoading", shown: { kind: "loading" } },
    { key: "gallery.fileBrowserEmpty", shown: { kind: "listed", rows: [], empty } },
    { key: "gallery.fileBrowserRows", shown: { kind: "listed", rows: rowsOf(t), empty } },
    {
      key: "gallery.fileBrowserError",
      shown: {
        kind: "told",
        told: {
          kind: "problem",
          text: t("fileBrowser.cantRead", { folder: "media" }),
          onTryAgain: () => undefined,
        },
      },
    },
  ];
}
