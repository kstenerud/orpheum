// SPDX-License-Identifier: MPL-2.0

import "./file-picker-words.ts";

import { useMemo, useState, type JSX } from "react";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";

import type { components } from "@orpheum/sdk/gen/api";

import { inNaturalOrder } from "./natural-order.ts";
import { libraryFoldersHost } from "./library-folders-search.ts";
import { BrowseFolder, type BrowseRow, type BrowseShown } from "./library-folders-view.tsx";
import { useLibraryFolder, type LibraryFolder } from "./library-folder-read.ts";
import type { MoreAction } from "./more-actions.tsx";
import { Still } from "./poster.tsx";
import { fromTheStart, itemRoute, resumes, type PlayStart, type Route } from "./router.ts";
import { useServices } from "./services.ts";
import type { SortChoice } from "./sort-choices.ts";
import { useTitleRead } from "./title-read.ts";
import type { Upward } from "./upward.ts";
import type { Resource } from "./resource.ts";

type FolderVideo = components["schemas"]["FolderVideoBody"];

/** How far into a video its resume point is, as a whole percent; none where it has none. */
function percentWatched(video: FolderVideo): number | undefined {
  const { durationMs, resumePositionMs } = video;
  if (durationMs === undefined || durationMs <= 0 || resumePositionMs === undefined) {
    return undefined;
  }
  return Math.min(100, Math.round((resumePositionMs / durationMs) * 100));
}

/** What a video's row says under its file name: its title and year, or that it is not matched. */
function underOf(video: FolderVideo, t: TFunction): string {
  const { title } = video;
  if (title === undefined) {
    return t("fileBrowser.notMatched");
  }
  return title.year === undefined ? title.name : `${title.name} (${String(title.year)})`;
}

/** A video's length in minutes, as its row says it; none where it is not known. */
function lengthOf(video: FolderVideo, t: TFunction): string | undefined {
  return video.durationMs === undefined
    ? undefined
    : t("title.runtime", { minutes: Math.round(video.durationMs / 60_000) });
}

/** What a library's rows need: the library, how to go somewhere, a folder's route, the words. */
interface FolderAt {
  readonly libraryId: number;
  readonly go: (route: Route) => void;
  readonly folderRoute: (folder: string | undefined) => Route;
  readonly t: TFunction;
}

/**
 * The rows of a library's folder (D539 §3): its folders first, then its videos, each in natural
 * order. A folder opens into its own; a video plays, resuming where it was left, its More offering
 * Play from the start, its title page where it is matched, and Show in Files.
 */
function rowsOf(folder: LibraryFolder, at: FolderAt): BrowseRow[] {
  const folders = inNaturalOrder(folder.subfolders, (subfolder) => subfolder.name).map(
    (subfolder): BrowseRow => ({
      key: `folder:${subfolder.path}`,
      kind: "folder",
      name: subfolder.name,
      details: at.t("fileBrowser.videos", { count: subfolder.videoCount }),
      onOpen: () => {
        at.go(at.folderRoute(subfolder.path));
      },
    }),
  );
  const videos = inNaturalOrder(folder.videos, (video) => video.name).map((video) =>
    videoRow(video, at),
  );
  return [...folders, ...videos];
}

/**
 * A video's row: OK plays it where the server says it was left, asked as a resume with a resume's
 * window, as every other list does, not at the list's own place (D633); its More is moreOf's.
 */
function videoRow(video: FolderVideo, at: FolderAt): BrowseRow {
  const { title } = video;
  const play = (start: PlayStart): void => {
    at.go({
      screen: "play",
      fileId: video.fileId,
      ...(title === undefined ? {} : { itemId: title.id }),
      start,
    });
  };
  const percent = percentWatched(video);
  return {
    key: `video:${String(video.fileId)}`,
    kind: "video",
    name: video.name,
    under: underOf(video, at.t),
    details: lengthOf(video, at.t),
    ...(percent === undefined ? {} : { percent }),
    onOpen: () => {
      play(resumes);
    },
    more: moreOf(video, play, at),
  };
}

/** A video's More: Play from the start, its title page where it is matched, Show in Files. */
function moreOf(video: FolderVideo, play: (start: PlayStart) => void, at: FolderAt): MoreAction[] {
  const { title } = video;
  return [
    {
      key: "start",
      label: at.t("fileBrowser.playFromStart"),
      onChoose: () => {
        play(fromTheStart);
      },
    },
    ...(title === undefined
      ? []
      : [
          {
            key: "title",
            label: at.t("fileBrowser.titlePage"),
            onChoose: () => {
              at.go(itemRoute(title.kind, title.id));
            },
          },
        ]),
    {
      key: "files",
      label: at.t("fileBrowser.showInFiles"),
      onChoose: () => {
        at.go({ screen: "files", libraryId: at.libraryId });
      },
    },
  ];
}

/**
 * Browse, the file browser's view of a library's folders (D539 §3): every single library's Folders
 * view, in rows, a video playing on OK, drawn from the file picker's set (file-picker.md §12). Back
 * goes up one folder, leaving the page only at the library's top (§4); opening a folder is a step of
 * the address, so the browser's Back and Forward move between folders. Search finds the library's
 * folders by name. On a wide screen a side panel shows the focused video (§5).
 */
export function LibraryFolders(props: {
  readonly libraryId: number;
  readonly folder: string | undefined;
  readonly choice: SortChoice;
  readonly upward: Upward;
  readonly folderRoute: (folder: string | undefined) => Route;
}): JSX.Element {
  const { t } = useTranslation();
  const { api, navigation } = useServices();
  const { upward, libraryId } = props;
  const [result, reload] = useLibraryFolder(libraryId, props.folder, props.choice);
  const parent = upward.crumbs.at(-1);
  const up =
    parent === undefined
      ? undefined
      : (): void => {
          navigation.up(parent.to, parent.isIt);
        };
  const go = (route: Route): void => {
    navigation.go(route);
  };
  const libraryName = upward.crumbs[0]?.label ?? upward.here;
  const searchHosts = useMemo(
    () => [libraryFoldersHost(api, libraryId, libraryName)],
    [api, libraryId, libraryName],
  );
  const at: FolderAt = { libraryId, go, folderRoute: props.folderRoute, t };
  const videos = result.state === "loaded" ? result.value.videos : [];
  return (
    <BrowseFolder
      folder={props.folder}
      here={upward.here}
      shown={shownOf(result, at, { here: upward.here, reload, up })}
      cameFrom={useCameFrom(props.folder)}
      onUp={up}
      onOpenFolder={(folder) => {
        go(props.folderRoute(folder));
      }}
      searchHosts={searchHosts}
      side={(row) => <SidePanel row={row} videos={videos} />}
    />
  );
}

/**
 * The row focus arrives on in folder: the folder it came up from, where the one shown before was
 * below it, so going up and down again keeps a person's place (file-picker.md §2).
 */
function useCameFrom(folder: string | undefined): string | undefined {
  const [seen, setSeen] = useState({ folder, before: folder });
  if (seen.folder !== folder) {
    setSeen({ folder, before: seen.folder });
  }
  const before = seen.folder === folder ? seen.before : seen.folder;
  if (before === undefined || before === folder) {
    return undefined;
  }
  const above = folder === undefined ? "" : `${folder}/`;
  if (!before.startsWith(above)) {
    return undefined;
  }
  const next = before.slice(above.length).split("/")[0] ?? "";
  return `folder:${above}${next}`;
}

/** What Browse shows of a folder's answer: loading, a problem to try again, or its rows. */
function shownOf(
  result: Resource<LibraryFolder>,
  at: FolderAt,
  folder: {
    readonly here: string;
    readonly reload: () => void;
    readonly up?: (() => void) | undefined;
  },
): BrowseShown {
  if (result.state === "loading") {
    return { kind: "loading" };
  }
  if (result.state === "failed") {
    return {
      kind: "told",
      told: {
        kind: "problem",
        text: at.t("fileBrowser.cantRead", { folder: folder.here }),
        onTryAgain: folder.reload,
      },
    };
  }
  return {
    kind: "listed",
    rows: rowsOf(result.value, at),
    empty: {
      kind: "empty",
      text: at.t("fileBrowser.noVideos", { folder: folder.here }),
      ...(folder.up === undefined
        ? {}
        : { next: { label: at.t("filePicker.up"), onPress: folder.up } }),
    },
  };
}

/**
 * Browse's side panel (D539 §5): the video focus rested on, its still where it is matched, its
 * title, length and how far it is watched; a folder, its name and count.
 */
function SidePanel(props: {
  readonly row: BrowseRow | undefined;
  readonly videos: readonly FolderVideo[];
}): JSX.Element | null {
  const { row } = props;
  if (row === undefined) {
    return null;
  }
  const video = props.videos.find((each) => `video:${String(each.fileId)}` === row.key);
  return (
    <>
      {video?.title === undefined ? null : <SideStill itemId={video.title.id} />}
      <h3 className="library-folders__side-name">{row.name}</h3>
      {row.under === undefined ? null : <p className="library-folders__side-said">{row.under}</p>}
      {row.details === undefined ? null : (
        <p className="library-folders__side-said">{row.details}</p>
      )}
    </>
  );
}

/**
 * A matched video's still, read as its title's page reads it (readTitle, under its key): its room
 * kept while it loads, so the name and details under it stay where they are drawn.
 */
function SideStill(props: { readonly itemId: number }): JSX.Element | null {
  const [item] = useTitleRead(props.itemId);
  if (item.state === "loading") {
    return <span className="library-folders__side-still" aria-hidden="true" />;
  }
  if (item.state !== "loaded") {
    return null;
  }
  const { art } = item.value;
  return (
    <Still
      className="library-folders__side-still"
      sourceSha256={art.stillSha256 ?? art.noPosterStillSha256}
      isNoPosterMarked={art.stillSha256 === undefined}
    />
  );
}
