// SPDX-License-Identifier: MPL-2.0

import "./gallery-words.ts";
import "./file-picker-words.ts";
import "./libraries-words.ts";

import type { JSX } from "react";
import { useTranslation } from "react-i18next";

import { FilePickerOpener } from "./file-picker-opener.tsx";
import type { PickerPlace } from "./file-picker-path.ts";
import type { FoundFolders, PickerHost, PickerListing } from "./file-picker-state.ts";

/** A folder's listing as the gallery's machines answer it: readable, holding what is given. */
function readable(given: Partial<PickerListing> = {}): PickerListing {
  return {
    state: "readable",
    isStillWaiting: false,
    folders: [],
    files: [],
    hiddenCount: 0,
    linkCount: 0,
    unreadableNameCount: 0,
    isFilesCut: false,
    notAllowedFolders: [],
    notAllowedFiles: [],
    unlistedFileCount: 0,
    ...given,
  };
}

/**
 * A made-up machine whose folders answer from answers, at once; a folder it isn't given is missing,
 * and one given as "never" a disk that never wakes. Nothing reads a server.
 */
function galleryMachine(
  name: string,
  answers: Readonly<Record<string, PickerListing | "never">>,
  given: Partial<PickerHost> = {},
): PickerHost {
  return {
    name,
    isAnswering: true,
    roots: [{ path: "/tank/media" }],
    userId: 1000,
    list: (path) => {
      const answer = answers[path] ?? readable({ state: "missing" });
      return answer === "never"
        ? new Promise<PickerListing>(() => undefined)
        : Promise.resolve(answer);
    },
    ...given,
  };
}

/** The folders of nas the listing opens on, and below. */
const nasFolders: Readonly<Record<string, PickerListing>> = {
  "/tank/media": readable({
    folders: ["Films", "Series", "Older", "Locked"],
    notAllowedFolders: ["Locked"],
    linkCount: 2,
  }),
  "/tank/media/Films": readable({ folders: ["Older"], unreadableNameCount: 1 }),
  "/tank/media/Films/Older": readable(),
  "/tank/media/Series": readable({ folders: ["a", "b"] }),
  "/tank/media/Older": readable(),
};

/** nas's folders as search finds them. */
const nasFound: readonly string[] = [
  "/tank/media",
  "/tank/media/Films",
  "/tank/media/Films/Older",
  "/tank/media/Older",
  "/tank/media/Series",
];

/**
 * A machine's folders found for search (file-picker.md §6): the pages given at once, then, where
 * isEndless, a walk that never ends until the picker closes; a walk that throws, where pages is an
 * Error, a machine not answering.
 */
function walk(
  pages: readonly FoundFolders[] | Error,
  isEndless = false,
): Pick<PickerHost, "folders"> {
  return {
    async *folders(signal) {
      if (pages instanceof Error) {
        throw pages;
      }
      yield* pages;
      if (isEndless) {
        await new Promise((resolve) => {
          signal.addEventListener("abort", resolve);
        });
      }
    },
  };
}

const media: PickerPlace = { hostName: "nas", path: "/tank/media" };

/** Each state the gallery opens the picker in (file-picker.md §3.4): its heading's key, its machines and where it starts. */
const pickerStates: readonly {
  readonly key: string;
  readonly hosts: readonly PickerHost[];
  readonly startAt?: PickerPlace;
}[] = [
  { key: "gallery.filePickerListing", hosts: [galleryMachine("nas", nasFolders)], startAt: media },
  {
    key: "gallery.filePickerWaking",
    hosts: [galleryMachine("nas", { "/tank/media": "never" })],
    startAt: media,
  },
  {
    key: "gallery.filePickerEmpty",
    hosts: [galleryMachine("nas", { "/tank/media": readable() })],
    startAt: media,
  },
  {
    key: "gallery.filePickerEmptyMount",
    hosts: [
      galleryMachine("nas", {
        "/tank/media": readable({ volume: { isMountPoint: true, fileSystem: "ext4" } }),
      }),
    ],
    startAt: media,
  },
  {
    key: "gallery.filePickerNotAllowed",
    hosts: [
      galleryMachine("nas", {
        "/tank/media": readable({ state: "failed", failureKind: "notAllowed" }),
      }),
    ],
    startAt: media,
  },
  { key: "gallery.filePickerGone", hosts: [galleryMachine("nas", {})], startAt: media },
  {
    key: "gallery.filePickerNotOpened",
    hosts: [galleryMachine("nas", {}, { roots: [{ path: "/tank/media", problem: "notOpened" }] })],
    startAt: media,
  },
  {
    key: "gallery.filePickerNotAnswering",
    hosts: [galleryMachine("nas", { "/tank/media": readable({ state: "notAnswering" }) })],
    startAt: media,
  },
  { key: "gallery.filePickerNoMachine", hosts: [] },
  {
    key: "gallery.filePickerMachines",
    hosts: [
      galleryMachine("nas", nasFolders),
      galleryMachine("nas2", { "/tank/media": readable({ folders: ["Films"] }) }),
      galleryMachine("attic", {}, { isAnswering: false }),
    ],
  },
  {
    key: "gallery.filePickerSearching",
    hosts: [
      galleryMachine(
        "nas",
        nasFolders,
        walk([{ paths: nasFound, unreadCount: 0, isDone: false }], true),
      ),
    ],
    startAt: media,
  },
  {
    key: "gallery.filePickerSearchNone",
    hosts: [
      galleryMachine("nas", nasFolders, walk([{ paths: nasFound, unreadCount: 0, isDone: true }])),
    ],
    startAt: media,
  },
  {
    key: "gallery.filePickerSearchPartly",
    hosts: [
      galleryMachine("nas", nasFolders, walk([{ paths: nasFound, unreadCount: 2, isDone: true }])),
      galleryMachine("loft", {}, walk(new Error("loft isn't answering"))),
    ],
    startAt: media,
  },
];

/**
 * The file picker's states (file-picker.md §3.4), each behind an opener as Add a folder offers it,
 * over made-up machines: a folder listed, with linked folders and a name that can't be read left
 * out and a folder its user may not open; a disk waking; an empty folder; a mounted volume with
 * nothing in it; one its user may not read; one gone; one not opened at the
 * start; a machine that stopped answering; none connected; and three machines, one not answering,
 * where a half-typed path and each of §3.3's refusals are typed; and search (§6) still looking,
 * finding nothing, and with folders it couldn't search.
 */
export function GalleryFilePicker(): JSX.Element {
  const { t } = useTranslation();
  return (
    <section aria-labelledby="gallery-file-picker">
      <h2 id="gallery-file-picker">{t("gallery.filePicker")}</h2>
      {pickerStates.map((state) => (
        <div key={state.key}>
          <h3>{t(state.key)}</h3>
          <FilePickerOpener
            opener={t("gallery.filePickerOpen")}
            label={t("libraries.addRootHeading")}
            hosts={state.hosts}
            startAt={state.startAt}
            wants="folder"
            onUse={(_, close) => {
              close();
            }}
          />
        </div>
      ))}
    </section>
  );
}
