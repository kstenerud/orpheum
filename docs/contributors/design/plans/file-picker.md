> **ABOUTME:** The design and build plan of FilePicker, the one part that chooses a folder on a media
> machine or a backup on the server: how it behaves, what the server adds for it, the restore's one
> question, the security rules, and the slices to build it in. Read it before changing the picker,
> the folder listing, the create-library form, a folder's move, or the restore from the web.

# A File Picker

- **Status:** IN PROGRESS — slices 0 to 2 built (2026-12-29): the picker, used by "Add a folder"
  and "This folder moved…", refined on staging by the owner's D883 to D886. Slice 4 built
  (2026-12-29) but for the new library's folders: the likeness and its endpoint, the dry run's
  likeness, the move's flow with its evidence and one question, and "Add a folder"'s refusals from
  the libraries the page reads; the create form reads no libraries, so its picker says nothing yet,
  and waits on slice 3's form. Slices 3 and 5 to 9 not started. Planned 2026-12-26. Designed with the owner on a canvas; every rule under "Decided" is
  the owner's. Audited against the code by agents that had no part in it, their findings folded in.
  Checked against the code again on 2026-12-29, and the owner's answers then recorded as
  [D881](../../decisions/working-notes.md): the swap's `swapping` state (§9.3), the walk's own window
  (§6), and one set of file widgets that Browse is drawn from too (§12).
- **Depends on:** [backup-restore.md](backup-restore.md), and for slices 6 to 8
  [web-restore.md](web-restore.md), which §9 amends.
- **Blocks:** [web-restore.md](web-restore.md)'s page.
- **Decisions it amends:** [D539](../../decisions/working-notes.md) §4 and §5,
  [D863](../../decisions/working-notes.md) §3, the rule that a new library's folders are one
  machine's (`library.NewLibrary`; [D359](../../decisions/working-notes.md) §3 already lets an added
  folder be on any connected node). It applies [D107](../../decisions/working-notes.md),
  [D671](../../decisions/working-notes.md), [D822](../../decisions/working-notes.md) §6 and
  [D864](../../decisions/working-notes.md). The amendments are recorded as
  [D881](../../decisions/working-notes.md).

## 1. What it is for

Three jobs, one part:

1. **A folder moved** (`repoint-root.tsx`): a NAS was reorganised, and a library's folder has to be
   found again.
2. **A library's folder** (`create-library.tsx`, `add-root.tsx`).
3. **A backup to restore**, on the server.

It replaces `Choose` and `ChooseOpener` in `file-browser-choose.tsx`. The FileBrowser part's other
use, Browse (`library-folders.tsx`), stays, and is drawn from the same widgets: §12.

The working prototype is handed over beside this plan, outside the repository as the other design
handoffs are (`picker-prototype.html`; its README lists the addresses of its states). It shows behaviour
and layout. Where it and this plan differ, this plan wins. Its code is not the app's: build with the
app's parts and tokens.

## 2. Decided

**Machines, then folders**

- The page passes the machines the picker may use. It can go nowhere else.
- Several machines: the top is the list of machines, then the folders that machine gives, then what
  is inside them. One machine: its folders are the top.
- A level with one choice is skipped, going up as well, so ‹ always changes what is shown. **Only the
  list of machines and a machine's list of given folders are ever skipped.** A folder inside one never
  is, however little it holds, or it could not be chosen. At the top there is no ‹.
- A machine that isn't answering is listed last, says so, and can't be opened.
- Media machines are passed for media folders alone. A restore passes the server alone, opening in
  its backups folder, and browses any folder the server's process can read (D888).

**Paths**

- With several machines, a path is written as scp writes one, `nas:/tank/media/video`, in the path
  field, in search results and in every sentence. With one, the path is plain (ui.md rule 16), and a
  typed machine's name is still understood.
- The path field is one editable text field. There is no crumb bar and no "Go to…".

**Moving**

- Pressing a folder opens it. To use a folder you go into it. The second press of a double-click is
  ignored, so it never opens a folder that has just been drawn under the pointer.
- Pressing a file marks it. The button then uses it.
- **Only ‹ goes up.** Back and Escape close the innermost layer, as everywhere else: the search, or
  what is being typed; then the question; then the picker.
- One button chooses, and says what: "Use movies". No folder is refused on sight: where the page knows
  the folder would be refused, a note says why and the button stays, plain and working; the server
  refuses on the press (D887 §2, D890 §4).
- After it is pressed, the page asks its question and the picker waits under it. Cancel returns to
  the picker as it was. The picker closes only when the page accepts.
- Opened again from the same page, it starts where it was.

**Rows**

- One plain list: folders, then files. A folder's row is its name, and a short state where it has
  one ("In Series", "Not answering"); a folder the node can't enter is drawn as any other and
  told only when pressed (D885 §3). No size, date or count in a row.
- Files of other types are hidden at first: "1 file of another type is hidden. Show all".
- A backup's row is its file name alone, which may wrap.

**Search**

- A magnifier beside the path turns search on and off. While it is on, the search text takes the
  path field's place and starts empty. Turning it off, or Escape, brings the path and list back.
- Matching runs at each letter wherever the list can be seen beside the keyboard. Where a virtual
  keyboard covers it, on a television, matching waits until the keyboard is put away.

**Restore**

- Exactly one confirmation: the backup's facts, the password it needs, the admin's own password,
  then Restore or Cancel. Cancel returns to the picker.
- **After a restore everyone signs in again**, and the question says so (§10 has what ends).

**A new library takes folders from several machines.**

**Taken as given**, and not part of this work:

- Every media node has a unique name that follows hostname rules: letters, digits and hyphens, no
  domain, capitals not mattering. It may differ from its machine's hostname. How it gets the name,
  and how it is renamed, belongs to the work on several media nodes. Today a node is known by its
  name alone, so two of one name are taken for one, and a renamed one is new.
- A Windows node writes its paths as MinGW does: `C:\Users\anna` is `/c/Users/anna`, a share is
  `//server/share`. The node converts at its own edge. There is no such node yet, and `pathtree.IsClean`
  refuses a doubled leading slash today, so this plan builds nothing for it, and only keeps the
  client's clean-up of a typed path in one function that can be told a machine's kind.

## 3. The part

New files under `web/apps/web/src/`, names a proposal:

| File | Holds |
| --- | --- |
| `file-picker.tsx` | The dialog: heading, bar, list, evidence, foot |
| `file-picker-state.ts` | Where it is and every move, a pure reducer with no React and no requests |
| `file-picker-path.ts` | Writing a path, reading a typed one, and suggestions; pure |
| `file-picker-search.ts` | Matching and order; pure |
| `file-picker-hosts.ts` | The media machines as hosts: listing and search through the API |
| `file-picker.css` | Its looks, from tokens |
| `locales/en-file-picker.ts` | Its words |

```ts
interface PickerHost {
  readonly name: string;
  readonly isAnswering: boolean;
  /** The folders it gives; one that could not be opened is listed, and says why. */
  readonly roots: readonly { readonly path: string; readonly problem?: "notOpened" }[];
  readonly list: (path: string, signal: AbortSignal) => Promise<PickerListing>;
  /** Absent where what is listed is searched in the client alone, as the backups are. */
  readonly folders?: (signal: AbortSignal) => AsyncIterable<FoundFolders>;
}
interface PickerProps {
  readonly heading: string;
  readonly why?: string;                       // one line under the heading
  readonly hosts: readonly PickerHost[];
  readonly startAt?: PickerPlace;              // or the nearest folder above that exists
  readonly wants: "folder" | { readonly isChoosable: (file: PickerFile) => boolean };
  readonly isShownAtFirst: (file: PickerFile) => boolean;
  readonly order: "natural" | "newest";
  readonly evidenceOf?: (place: PickerPlace, signal: AbortSignal) => Promise<Evidence>;
  readonly onChoose: (place: PickerPlace) => void;   // the page asks, then closes the picker
  readonly onClose: () => void;
}
```

`PickerPlace` is `{ hostName, path }`. The part never splits a written `host:/path` to learn a place:
it carries the two apart, and writes them together only to show them.

**Reuse:** `ModalDialog` (`isLarge`, 48rem; with evidence a new named size, 64rem), `StatusNote`,
`ActionRow`, `IconButton`, the icons, `inNaturalOrder`, `modal-layer.ts`, `focus-navigation.ts`,
`field-keyboard.ts`, `input-mode.ts`. New parts go in ui.md's catalogue and `/ui-gallery`, every state
of §3.4 among them.

### 3.1 Where the parts stand

The width asked is the picker's own (`@container`), not the window's.

| Width | Evidence | Buttons |
| --- | --- | --- |
| 680px or more | A panel at the right | Use, then Cancel, to the right of the path field, on its line (D885 §2) |
| Less | One line over the buttons | In the foot, the main one reading "Use this path" |
| Under 36rem | The same | In the foot, the sheet's width |
| Television | A panel at the right | Beside the path field, one Right from any row |

- **The list has the picker's whole width** under the path field (D883, the owner, 2026-12-29: a
  column of buttons at the right took the room a long name needs). One set of buttons is drawn and
  the grid places it; the main button's two words are both drawn and the width shows one, so its
  accessible name is always what it shows.

- The dialog's height is fixed, so it never resizes between folders. The list alone scrolls. On a
  phone it uses `dvh`, and with the keyboard up the bar, some of the list and the foot stay in view.
- The path field shows its end when it isn't being edited, as the folder's name matters most. With
  several machines on a narrow picker the machine can then be scrolled out of sight, so **the heading's
  line or the evidence always names the machine there** ("On nas").
- Coral (the main button's look) follows confidence: evidence `good`, or no evidence asked for. For
  `unsure`, `doubtful` and `checking` the button is plain and works. There is no `refused` (D890 §4).

### 3.2 Input

| To | Mouse or finger | Keyboard | Remote |
| --- | --- | --- | --- |
| Start | | On the row it came from, else the first; never in a text field | The same |
| Open a folder | Press it | Enter | OK |
| Go up | ‹ | Left from any row to ‹, then Enter | Left, then OK |
| Move | Scroll | Up, Down, Home, End, Page Up and Down, a name's first letters | Up, Down |
| Reach the buttons | Press | Right, or Tab | Right |
| Edit the path | Press it | `/` or Ctrl+L, or Up from the first row | Up from the first row, then OK |
| Search | Press the magnifier | Tab to it | Up, then Right |
| Choose a file | Press it, then the button | Enter, then the button | OK marks it and goes to the button |

- After ‹, focus lands on the folder it came out of. After a cancelled question, on the button.
- Focus never lands on nothing: an empty or refused folder puts it on the state's own button, else ‹,
  else Cancel.
- `/` and Ctrl+L are taken only while focus is in the picker and not in a text field.
- The rows are a list of buttons, each with its whole name as its accessible name and its state read
  after. Opening a folder says its path and how many folders it has in a polite live region, once.
  Evidence, how many folders fit what is typed, how many results a search has, and "still looking" use
  the same region, no oftener than every two seconds.
- The main button names no place (D883): beside the path field it says "Use", and the field writes
  the place it uses, the file marked where a file is wanted; at a phone's foot, away from the field,
  "Use this path". Where there is no place to use, at the machines, it is drawn disabled.
- `modal-layer.ts` opens on a dialog's first field. The picker needs the opposite. `useModalLayer`
  already has the option (`shouldFocusFirstField`), and `ModalDialog` hard-codes it to true: give
  `ModalDialog` a named prop for it, not a focus call of its own after opening, which would raise a
  keyboard.
- `onBack` returns true while there is a layer to close (search, an unfinished path) and false
  otherwise. Silk's Back is a step in the history, not a key: `useHistoryBackCloses` holds one entry
  and holds it again after each `onBack` that returned true, and a test covers search open, then
  Back, then Back.

### 3.3 The path field

Reading it is a pure function of the text, the hosts, and where the picker is. What it answers:

| Typed, then Enter | Answer |
| --- | --- |
| `nas:/tank/media` | Opens it. The machine's capitals don't matter |
| `nas:` | The folders that machine gives |
| `/tank/media` | On the open machine. If only another has it, that one is offered. At the top: opens if one machine has it, asks which if several |
| `nas:films` | "After nas: the path starts with /" |
| An unknown machine, or one not answering | Which it is, and the machines there are |
| Spaces, quotes, doubled or trailing slashes | Cleaned, then opened. A name's own spaces inside the path stay |
| A `..` or `.` | Resolved in the text first, then held to the machine's folders as any other |
| A file's path | Opens its folder, and marks it if a file is wanted |
| A name that isn't there | What is missing and in which folder, the nearest folder to open, and one spelled the same but for capitals or accents |
| `\\nas\media`, `Z:\films`, `smb://…` | "That's the path another computer uses", and the folders this machine gives |
| Outside what the machine gives | Says so, and lists what it gives. In a container a folder can have another path than the NAS shows |

- Known names are matched first, the longest first, before a drive letter is looked for.
- While typing, matching folders are listed, from the last whole folder's listing. No request per
  letter: one per folder, when a `/` completes it, after 150 ms, the older one aborted. None on a
  television.
- Enter opens exactly what is typed, never the first suggestion.
- **Every path the picker can't use is said in a requestor** (D883, D884 §1): a typed path that
  opens nothing, a name that isn't there, a folder there that can't be read (gone, its user not
  allowed, its read failed, its machine not answering, not opened at its start), a file typed where
  a folder is wanted, and the page's refusal. It is a small alert dialog over the picker, its
  sentence the heading, its detail under it, its ways on (the machines there, the folders a machine
  gives, the one spelled alike, Try again) buttons beside OK, which has focus. A way on opens its
  place. OK, Escape and Back close the requestor alone, never the picker, focus in the path field.
  The chooser has no status line of its own (D884 §3); a hidden live region speaks.
- **The picker stays at the deepest folder of the path it can read** (D884 §2), walking up by the
  listings it asks for anyway: the path field holds that folder and the list shows it. Where not
  even the machine's folder can be read, it goes back where it was when the path was typed.
- Leaving the field with a typed path opens it, Tab as Enter does, focus then on the first row; a
  path that opens nothing is said in the requestor. Use with a typed path not yet opened opens it
  first, and uses it where it reads (D884 §4).
  Pressing Cancel, ‹, a row or the magnifier acts at once and is never swallowed by the field's
  leaving: judge by what the last pointer press was on, else by where focus goes (Safari moves no
  focus to a pressed button), never by a timer.
- Several quick moves: only the latest listing asked for is drawn.

### 3.4 States

Each is in the prototype, and each has its words in the locale file and its place in the gallery:
listing; a disk waking (after one second: "Waiting for nas to read archive", with the seconds); empty,
or what kind of nothing it shows (no videos, no folders, no files of the kind wanted, only hidden
items, nothing to show), with what the node knows of a volume there, said inside the list's box and
not as a row (D884 §6); a mounted volume with nothing in it, a warning in the warning's look rather
than an empty note, as it most likely means a volume mounted wrong (D884 §6); a volume the mount table
names but that isn't mounted, said over a folder's rows too; a folder the node's user may not
enter, drawn as any folder and told in the requestor when pressed or typed (D885 §3); a file it may not
read, where a file is wanted, drawn subdued and inert, saying "Orpheum can't read it" (D884 §5); not allowed, naming the user id the node runs as; gone; a folder the node
could not open at its start; a machine that stops answering while open, which heals by itself; no
machine connected at all; a half-typed path; each of §3.3's refusals; search still looking, nothing
found, and partly unsearchable; names still being compared; refused.

File names come from a disk and are shown as text alone. Control characters and line breaks are drawn as
a visible mark, and each name is wrapped in `<bdi>`, so a name holding right-to-left overrides cannot
reorder the row beside it. A name that is not valid UTF-8 never reaches the client: JSON changes its
bytes, so the folder could not be asked for again, and two such names could look the same. The node
leaves these out and counts them (`unreadableNameCount`), and the list says "1 name here can't be read,
so it isn't shown".

## 4. The listing

`GET /nodes/{name}/folders` is kept, and only added to
([api-compatibility.md](api-compatibility.md)):

| Added | Why |
| --- | --- |
| `files`, names in byte order, when the request says `includesFiles=true` | A person knows a folder by its files. Regular files alone: no link, no hidden file, no socket or device |
| `hiddenCount`, `linkCount` | "2 linked folders aren't shown", which D359's rule makes a puzzle otherwise. `hiddenCount` is never shown (D882 §1) |
| `ownVideoCount` | "No videos in here", within today's 300 ms budget, absent past it |
| `unreadableNameCount` | §3.4 |
| `failureKind`: `notAllowed` | A permission error is folded into `failed`. A new field: `state`'s enumeration stays closed to old clients |
| `isStillWaiting` | The core's own 5 s passed while the node's listing goes on. Not for any other failed ask: today a node gone mid-ask takes the same branch in `Folders` |
| `includesCounts=false` in the request | §5 lists many folders and needs no counts |

- **Whole or by pages:** a page is at most 500, and each page lists the whole folder at the node again,
  so 10,000 files would be 21 listings. The picker asks for the whole in one answer: the route takes
  `PageOrWholeInput`, a limit left out giving everything.
- The cursor today is a folder's name. With files the cursor covers folders and then
  files, says which it is in, and an old cursor still reads.
- **Bounds:** `maxFolderListingBytes` is 8 MiB, and a listing past it fails whole. The node cuts the
  files at 10,000 and says so (`isFilesCut`); folders are never cut.
- The node reads the folder once for both, in `MediaRoot` beside `Subfolders`, under the same
  `checkRealFolder`. `folderListings.join` keys on the path alone, so the two new choices join its
  key, or one asker gets the other's answer.
- **The picker asks again by itself** while `isStillWaiting`, up to the node's 30 s window, and shows
  the seconds. The node shares the running listing, so asking again costs nothing.

`GET /nodes` adds `uid`, `gid` and `roots: [{ path, isOpen, isSystem }]`, and leaves `rootPaths` as it is:

- `isSystem` marks the folder the node makes the server's own videos in (`hello.SystemFolder`), which
  is among `rootPaths` today. The picker leaves it out: it is not the owner's, and it would stop a
  machine's only folder being skipped to. `create-library.tsx`, `library-offer.tsx` and the folder move
  leave it out too.
- `uid` and `gid`, the node's own from its hello, for "It runs as user 1000 on nas, and that user can't
  read this folder".
- `isOpen: false` is a configured folder the node could not open when it started, which
  `openRootsThrough` drops with an ERROR line today, so a missing disk vanishes. The hello gains the
  paths. The words say to mount the disk and restart Orpheum there, which is what it takes.

**Two versions** stand for two wires: `nodeproto.ProtocolVersion`, between core and node, and
`ProtocolVersion` in `internal/core/api`, held to `testdata/protocol-surface.json`. This changes both.
Raise each once above the version the last release carries, and after that only re-record
(`make record-protocol`) as the wire changes: `OldestProtocolVersion` is `ProtocolVersion`, so every
raise refuses the clients before it. v0.12.0 carries the core's 14 and the node's 101, so the first
slice that changes a wire raises it to 15 or 102, and later slices before the next release only
re-record.

## 5. Is this the right folder?

Only for a folder that moved. The side panel says how many of the lost folder's names are here.

`GET /nodes/{name}/folders/likeness?path=&fromNodeName=&fromPath=`, admin only, changes nothing:

- **The names it knows** are the first name below `fromPath` of each place the database has there, a
  folder's or a file's, each once: of the live places, or, where there are none, of the removed ones,
  which a move carries too. A new query gives the distinct first names. `ListPlacesUnder` returns every
  row, and this is asked at each folder opened.
- **It lists files as well as folders** (`includesFiles`). A library of films lying straight in their
  folder knows only file names, and the right folder would otherwise match none.
- **It compares** with the names in `path`, in each folder directly inside it, and in the folder above
  where the machine gives that one. Names are compared in NFC, as elsewhere, and exactly otherwise.
- It asks the node through the listing of §4 without counts, one folder after another, at most 200
  inside folders and 3 seconds in all, and stops when the caller goes. Past a limit it answers what it
  has with `isComplete: false`.
- **It answers** `knownCount`, `matchCount`, up to three `missingNames` and `extraCount` for `path`,
  and the best folder inside and the one above, each with its count.

| Found | The panel | Evidence |
| --- | --- | --- |
| Half or more | "This looks like Films. 23 of the 24 names that were in films are in here." | `good` |
| A quarter to a half | "This looks like part of Films. … Use this folder now, then add the other one to Films." | `unsure` |
| Fewer | "Probably not this one. None of the 24 names … are here." | `doubtful` |
| No name known | No evidence, and a plain button | none |
| The folder that moved | (i) "This is the original folder. Choosing this would have no effect." | `unsure` |
| A folder above it | (i) "This is a parent folder of films. Choosing this would expand the library's reach." | `unsure` |
| The folder above has more | (i) "The parent folder has 23 of the 24 things that were in films." No button goes there | unchanged |

- **Nothing is refused on sight** (D887 §2): Use is never disabled in the folder-moved picker. The
  dry run (`POST /repoints/preview`) is asked for the folder that is open, after 300 ms there, only for
  `scanInProgress`, which it says, leaving the button. What the server refuses is said on the press,
  in the requestor (D884 §1). Each note is a line with an information icon (D887 §4).
- **Use on the folder that moved closes the picker**, nothing changed (D887 §5). **Use on a folder above
  it** asks "Make {folder} this library's folder?": the library's folder at the one that moved becomes
  the chosen one, every place keeping its id and path, folders inside staying, and a scan of the new
  folder reads the rest; anything another library knows there is still refused (`targetHoldsKnown`).
  `TestRepoint_AFolderAboveALibraryFolderBecomesItsFolderAndNoFileMoves`.
- The dry run doesn't count what the new folder holds, so an empty folder passes it. Its report gains
  the likeness, and the question says it: "None of the 24 names are there."
- For a new or an added folder there is no likeness. What the add would refuse, by D671's rule from
  the libraries the page already reads, is `doubtful` with a note saying why, the button kept (D890
  §4): the same folder as another library's, or for an added folder one its own library already
  reads. A folder of another library's inside is allowed, and said ("Series
  has a folder inside this one. Its videos stay in Series."). The server still judges on the press,
  and its refusal is said in the picker's requestor (D884 §1).

**The page's flow for a move**, all in the picker's place: picker, "Use movies", then the dry run's
report as `ConfirmDialog`'s body with its red action (D822 §6), one question. The middle dialog that
stood here, with its "Check what moves", is gone. The picker opens at once from "This folder moved…". If the dry run
fails or refuses after the press, the picker's requestor says why and the picker stays.

## 6. Search

The search text never leaves the client. The server gives folder names, and the client matches.

`GET /nodes/{name}/folder-names?cursor=&limit=`, admin only, answers folders' paths across that
node's media folders, `nextCursor`, `unreadCount`, and `isDone`. The client takes a page's counts only
where it is not `isWaiting`, the last one's among them.

- **The cursor is the last path given**, and nothing is kept between requests. The node walks depth
  first in byte order and takes up after the cursor by reading its parents' listings again. A folder
  that has gone meanwhile is passed over. The core checks the cursor is a clean path in one of the
  node's folders before it passes it on, and the node checks again.
- **Each folder is read as its own operation on the disk gate**, with a window of the walk's own,
  shorter than the file-open window's 30 s, and a walk's read that passes it **never marks the root
  stuck** (D881 §2). A read past `diskwatch.Run`'s window marks the whole root or mount stuck today
  (`internal/node/diskwatch/gate.go`), failing every other read there, a film's open among them, until
  it returns: a search must never do that. The folder is counted as unsearchable, and that root's walk
  ends. One operation for the whole walk would be counted as a stall too.
- **A folder's read is shared by its path and outlives its request**, as a listing's does
  (`sharedReads.join`, `context.WithoutCancel`). `diskwatch.Run` leaves a read running when its context
  ends, and doesn't mark the root stuck: on a dead share, each page would leave one more thread in the
  kernel, the pile-up `diskwatch` exists to prevent. The walk itself stops with its request: it starts
  no further read.
- **A finished read's answer is kept until the next page takes it**, 30 seconds at most, where
  `sharedReads` drops it as the read ends. Without this a folder that takes longer than a page to list
  can finish between two asks each time, be read again each time, and never be passed.
- A page ends at 2,000 folders or after one second, and **before reading below its last folder**, so a
  folder that can't be read is counted once. It has a limit of its own, as `PageInput` allows 500. One
  that got no further because a read is still running says `isWaiting`, with the same cursor, and the
  client asks again at once. A read that reaches its window ends that root's walk, and is counted as
  unsearchable.
- One page at a time on each node; another waits its turn, up to five seconds, and is then `isWaiting`.
  The core waits ten seconds for a page, not `folderListingWait`'s five.
- **Order and nesting:** the given folders are results themselves. They come in byte order of their
  paths, then each depth first, names compared one by one and not as whole paths ("a", "a/x", "a b" and
  "a-b" sort otherwise). A given folder inside another is passed over in the outer one's walk, or its
  folders would come twice and a cursor in it would end the outer walk. The system folder and those not
  open are not walked. `models/walk` in the handover runs these rules against a plain walk.
- It follows no link, passes over hidden folders (D882: a hidden root is reached only by its typed path), names that are not UTF-8 and
  `videofile.IsSystemFolder`, and goes 32 levels deep at most. A folder it can't read is counted and
  passed over; a stalled disk ends that root's walk and is counted.
- The client stops at 100,000 folders for a machine and says so: "Only the first 100,000 folders were
  looked at." A pool with a folder for every film has a few thousand.

In the client:

- It starts when search is first turned on, a walk for each machine answering, and what it finds is
  kept until the picker closes. Closing aborts it.
- **What matches:** the text ends inside the path's last name. "edia/vid" finds
  `nas:/tank/media/video`, and nothing inside it. Capitals and accents don't matter, `\` counts as `/`,
  a leading `/` means the start of a name, and a trailing `/` is dropped. A machine's name and a colon
  keep it to that machine: "nas:vid". Fewer than two letters list nothing.
- **Order:** paths that end exactly with the text, then whole names, then the shortest, then natural
  order. The first 50, with the count of the rest. New finds go below what is drawn, so a row never
  moves under a finger; the order is made again when the text changes.
- Enter goes to the first result and doesn't open it. A result opens its folder and ends the search;
  ‹ then goes up its real folders. Turned on again, it holds the last text, selected.
- For backups it matches the listed files' names, asks nothing, and a result marks the file.
- "Still looking. 1,840 folders so far.", "No folder ends that way.", "3 folders couldn't be
  searched." and "loft isn't answering, so it wasn't searched." are four different things, and never
  stand for one another.
- On a television nothing is matched while its keyboard is up. Done, which is Enter, shows the results
  and goes to the first; with none, focus stays in the text, selected. The path field behaves the same.
  Silk may close its keyboard with Back and send no Enter: what was typed is then matched when the
  field is left or the next arrow comes.

## 7. A new library over several machines

- `POST /libraries` and `POST /libraries/preview` take `folders: [{ nodeName, path }]`. `nodeName` and
  `rootPaths` become optional and still work. Both forms at once, or neither, is refused at
  `body.folders`. A refused folder is named by its place, `body.folders[1].path`.
- `library.NewLibrary` holds one `NodeID` with its `Roots`. It becomes a list of folders with their
  nodes, for its other users too: `cmd/orpheum/dev_seed.go` and `systemvideos`. The client names
  `body.rootPaths` in `problem.ts` and `library-draft.ts`, and learns `body.folders`.
  `newLibraryFolders` and `nestedLeftOut` run for each node, since folders on two nodes never nest. The
  library and all its folders are one write; then a scan is asked for each. Every node must be connected
  at the press, or nothing is made, and the refusal names the machine.
- **The form** (`create-library.tsx`) shows the folders chosen as rows, each `nas:/tank/media/films`
  with a remove button, and one "Add a folder…" that opens the picker over every media machine. It
  keeps folders of every machine. `foldersTicked` and `onAConnectedNode`, which drop one machine's
  folders for another's, go. A folder already chosen, or inside one chosen, says so in the picker.
- The page that offers a library for each folder (`library-offer.tsx`) keeps its one-press way, and
  sends the new form.

## 8. Paths written one way

`libraries.root` is `"{{node}}: {{path}}"` today, so what a page shows can't be pasted into the
picker. It becomes one function, `placeText(nodeName, path, isOneMachine)`, in `file-picker-path.ts`,
used wherever a folder and its machine are named (`library-manage.tsx`, `library-offer.tsx`,
`repoint-root.tsx`, `folderMore`), and the locale's two strings go.

## 9. Restoring a backup

This section replaces [web-restore.md](web-restore.md) §3, changes its §4 and §5, and adds to its §7.
Edit that plan in slice 0, so one place says each thing: the picker here, the restore itself there.

### 9.1 What the person does

1. **Updates and backups → Restore a backup…** opens the picker in the backups folder. With a copies
   folder, its top lists the two. It says how to use a backup from elsewhere: put it in the backups
   folder, said by the install's route, since a container cannot know the path its machine uses:
   `orpheum/core/backups` in the app data folder; on a Synology `data/core/backups` in the project's
   folder; on Windows, whose data is in a volume of Docker's with no folder on the PC, the copies
   folder, `backups` beside the compose file. **Amended by D888:** the picker browses any folder the
   server's process can read, so a backup elsewhere on the server's machine is chosen where it is.
2. They choose a file: newest first by its modified time. A file whose name ends in `.tar.gz` or
   `.sqlite` shows and enables Use this backup (D888 §2); others are hidden at first.
3. **Use this backup** reads that one file. Meanwhile the button is busy and says "Reading the
   backup…"; Cancel stops it.
4. **One question**, "Restore this backup?", `ConfirmDialog` with these lines:

| Line | Says |
| --- | --- |
| File, Made, Size | The name, the date in words in the server's time zone, the size |
| Made by | Where the backup's mark proves it (§10): "This server, by itself", "An admin, on this server", "This server, before a restore". Otherwise "It can't be checked that this server made it", as for another server's, any made before the mark, and a database alone |
| Orpheum version | The same, or older and brought up to date |
| Keys | Inside and sealed; inside and not sealed; in `orpheum-keys.sealed` beside it; none |
| What it brings back | Accounts, libraries, settings and what was watched, as they were then: people removed since come back, roles and passwords are the ones of that day. Never the videos |
| Who is signed in | No one: everyone signs in again, and app keys and open invitations end |
| What's here now | Replaced. A backup of it is kept first |
| What happens | The server restarts, which stops everyone watching; or, where nothing restarts it, that it must be started again by hand (D864 §5) |
| Backups password | Only where the keys are sealed. Under it, a tick to restore without it, with what that costs |
| Your own password | Always, but on a new server with no accounts |

5. **Restore** checks both passwords. A wrong one is said at its field, the question stays, and nothing
   has changed. Then the page says the server is restarting, waits, and says **which** came back: the
   restored server, or the one from before with the reason.

- A backup that can't be restored gives the reason and Cancel alone.
- **`ConfirmDialog` is extended**, as `dangerous-actions.test.ts` allows no second confirm. Each is a
  named option with a test: it stays open and busy until the action answers, where today it closes
  before it calls `onConfirm` and a wrong password would lose the question; it starts on Cancel though
  it holds fields, where `useModalLayer` goes to a dialog's first field; it has a wide size, as a
  confirm is 24rem; and only its consequence describes it to a screen reader, not every line.
- Two password fields break ui.md rule 6's one field. Write the exception beside the part, with its
  reason: the owner asked for exactly one confirmation, and what a stray press outside loses is two
  passwords. A press outside while Restore is busy does nothing.
- The own password is `autocomplete="current-password"`, with the admin's name in a hidden username
  field beside it. The backups password has its own name and `autocomplete="off"`, which Chrome may
  ignore: the owner's walk looks at what a password manager offers.
- Enter in a password field presses Restore once every field asked for is filled; otherwise it goes to
  the next empty one.

### 9.2 The endpoints

**Amended by D888:** a backup is named by **its absolute path on the server's machine**, and the
picker browses any folder the server's process can read, starting in the backups folder. The places
call (`GET /backups/places`) gives where it opens and a backup's endings; the folder call
(`GET /backups/folder?path=`) lists a folder as a node's picker does; the check takes `{ path }` and
refuses a relative path, a `.` or `..` step, a hidden name, a backup still being written and a name
without a backup's ending before it opens anything. What the table below says of `GET /backups/files`
and of a place and a name is superseded by D888. *Before D888:* a backup was named by a place and a
plain file name, never a path, which held a restore to the two folders.

| Call | Does |
| --- | --- |
| `GET /backups/files` | Each place's directory, and its regular files: name, size, made at, kind |
| `POST /backups/restore/check` | Copies the file aside (below), runs `MakePlan` on the copy, and answers the facts for the question and a random `checkId` |
| `POST /backups/restore` | Takes the `checkId`, checks the passwords, writes the restore order, answers 202 with a `restoreId`, then the server restarts or halts |
| `DELETE /backups/restore/check/{checkId}` | Cancel: removes the copy |

- **Everything after the check uses a private copy**, never the file again. `MakePlan` opens its source
  by its path several times, SQLite opens a `pre-migrate-v*.sqlite` by its path with any `-wal` beside
  it, and the copies folder may be a share others write to, or not be mounted at the next start. So the
  check opens the file through its folder's `os.Root`, refuses anything `Lstat` doesn't call a regular
  file, and copies it from that one handle, with its SHA-256, to a 0600 file in the restore's own folder
  (§9.3). `MakePlan` looks into the copy's database there too, under a name from the `checkId`:
  `ExtractBackupDatabase` writes it to the run directory today, which the node can read, with every
  password's hash in it. `orpheum-keys.sealed` beside it is taken the same way, at most 1 MiB.
- **The copy goes** on Cancel, where its file is refused, ten minutes after its check unless a restore
  has been asked for, and at a start where no order names it. An order's copy stays until the order is
  done, however long a halted server waits. A wrong password removes nothing: the question stays.
- **One at a time.** A new check ends the one before it and waits until it has stopped, so a tab closed
  on a check locks no one out. A check that ends without an answer removes its own copy, as the client
  has no `checkId` yet. 409 is only for a restore already accepted. Everything here takes the request's
  context, which `readArchive` and `extractInto` don't today, so Cancel ends the reading.
- `restore` takes `ownPassword`, and `keysPassword` or `withoutKeys: true`. A sealed backup with neither
  is refused at `body.keysPassword`. A `checkId` not known any more is `checkExpired`: the page
  checks again by itself, and shows the question afresh, since the facts may differ.
- The names in the answer are the file's own, the size what was read, and a failure is a code with
  plain words: `notABackup`, `newerOrpheum`, `tooOld`, `unreadable`, `noRoom`, `keysNotThisBackups`.

### 9.3 Added to the restore itself

web-restore.md §4 stands, changed so that a restore is **made whole beside the live data and then
swapped in**. The old and the new never mix, and a power cut leaves one or the other.

- **The restore's own folder** is `restore/`, 0700, beside `persistent/`: `filepath.Dir` of the
  instance's persistent path, a new field of `instancedir.Paths`. It is on the same disk, seen by no
  node, and in no backup. The order lives there too, not in the run directory as web-restore.md §4.2
  says: the compose files give the node that directory to write, with the same user, so a node taken
  over could leave an order for any old backup.
- **Every restore writes an order**, `orpheum restore`'s too, and there is one code for both. It holds
  a state, the `restoreId`, the copy's SHA-256, and the opened keys sealed by this server's key. Each
  state is a whole file, renamed into place and synced before what follows it.

| State found | What is done |
| --- | --- |
| `asked` | Mark it `making`. Remove any `persistent.old` or `persistent.new` left from before. Check the copy against its SHA-256. Keep the backup of what is there. Make `persistent.new` (below). Mark it `swapping`. Any failure so far: `done`, `notRestored` |
| `making` | Not tried again: `done`, `notRestored` |
| `swapping` | **Judge by `persistent.new`, then `persistent.old`** (D881 §1). `persistent.new` not there: both renames are done, so mark it `swapped`. There, with `persistent.old` there: the first rename is done, and whatever is at `persistent` was written since (a start's `WriteConfigs`, `default-config`) and holds none of the data: rename it to `restore/persistent.stray`, which nothing removes. There, without `persistent.old`: if `persistent` holds a `config.toml`, rename it to `restore/persistent.old`; a missing `persistent` is as done; an empty one is removed, as Go's `Rename` refuses to replace any folder; one that is not empty and holds no `config.toml` is `done`, `notRestored`. Then rename `persistent.new` to `persistent`, and mark it `swapped` |
| `swapped` | Discard `cache.db` and its side files: it was made from the data that went, whose row numbers the restored data may give to other rows. Mark it `done`, `restored` |
| `done` | Remove `persistent.new`, `persistent.old` and the copy. Start |

  - The first rename refused, as where `persistent` is a mount of its own: mark it `done`,
    `notRestored`, **before** removing anything.
  - The second refused: rename `persistent.old` back, then the same. If that is refused too, or
    `cache.db` can't be discarded, the server halts with words and doesn't exit, or
    `restart: unless-stopped` would start it for ever.
  - A removal that fails under `done` never stops a start; the next one tries again.
  - `persistent.old` is never removed while `persistent` holds no `config.toml`. It is renamed back.
  - `persistent.old` is removed only under a `restored` outcome. A `notRestored` one leaves it, and
    says so (D881 §1).
  - Found at the check of 2026-12-29: judged by `persistent.new` alone, a crash after the first rename
    and a `config.toml` written into a new `persistent` meanwhile ended in `notRestored`, and `done`
    then removed `persistent.old`, the only old data. `models/swap` passed it because nothing in it
    writes between two starts. **The model gained that writer** (2026-12-29): between any two starts
    a `config.toml` is written where none is, or a file that is not one. With these rules it passes
    (84,360 runs, 0 bad); with the old ones, judged by `persistent.new` alone and `done` removing
    `persistent.old` whatever the outcome, 3,276 runs lose the old data.
  - Moving a stray `persistent` aside refused, under `swapping` or before a rename back: the server
    halts with words, as when the rename back is refused. `persistent.old` is then the only old data,
    and nothing may start over it. The model needs this rule: without it, a refused move fails the
    start with nothing told.
  - Both parent folders are synced after each rename.
  - `done` holds no keys, and stays until the next order takes its place.
- **Prove it as `models/swap` in the handover does**: a real folder, stopped before every step, twice
  over, with each rename and removal refused once and always. The data must be all old or all new, the
  outcome told true, the cache never the old one's, and no start repeated for ever. That model passes
  with the rules above. It fails when the outcome is written after the removing, when a refused second
  rename isn't undone, when the renames are judged by `persistent.old`, or when the old cache is kept. The
  rules on leftovers and the empty folder are a second guard, and no stop in the model needs them.
- **Making `persistent.new`:** the present files a backup with its keys would hold
  (`persistentFileNames`, so never the database, its `-wal` or `-shm`, or a hidden file), without a
  database set aside; then the backup's files over them; then the opened keys as `installKeys` puts
  them; and last this machine's own installation id (D437 §5). For a database alone, `store.CopyBackup`
  into it. Then open that database, migrate it, and end what §10 says ends, in one write; close it. Its
  migration keeps its snapshot in `restore/`, not in the backups folder, where it would take the place
  of the live server's own.
- The order's keys are opened with the `secret.key` in the old `persistent`. If it no longer opens them,
  the outcome is `notRestored`, never a restore without keys that nobody chose.
- **Where it is looked for:** in `commandStart` before `startDeployment`, which reads the kept
  `network.toml`; and in `loadInstanceConfig`, after `loadInstance` and before `loadConfig`. The full
  config is `persistent/config.toml`, so between the renames any later place fails on the missing file
  and never finishes the swap. `instancedir.Open` is left as it is.
- **The lock** is taken once by the start and handed on to `openAndWire` and to `Restore`, which take it
  themselves today: a second `flock` in one process is refused. Another command reads the order without
  the lock. At `swapping` or `swapped` it takes the lock and finishes; if the lock is held it stops with
  "A restore is being finished". At `asked` or `making` it runs on the old data. `doctor` says a restore
  waits; `restore`, `migrate` and `reset-admin` refuse, since what they change would be lost, and
  `orpheum restore --cancel` takes back an order still `asked`, as on a halted server.
- **`orpheum restore` changes with this**: it ends every sign-in too, and migrates at once, where
  `Plan.Describe` says "on the next start". Where `persistent` is a mount of its own it can no longer
  restore in place, and says to point `persistent_dir` at a folder inside the mount. The new decision
  says all this, and its words and tests follow.
- **Room:** the check counts the unpacked size as it reads. It needs room in `restore/` for the copy,
  the unpacked files with those carried over, and the migration's snapshot; and in the backups folder,
  which may be on another disk, for the backup kept first. Too little is `noRoom`, with how much is
  missing and where.
- **What restarts it.** Decide by the install route, or web-restore.md §4.5's flag, never by
  `Dependencies.Restart` being set: it is set on the install script's route too, where only the
  handler of `POST /system/restart` refuses it, and nothing starts that server again. Where it may be
  used it sends the process SIGTERM, and `restart: unless-stopped` starts it again whatever its exit
  status. Check the Mac's launcher and the units.
- **How the page knows the outcome.** Every sign-in has ended after a restore, so the page can't ask as
  its admin. `GET /health` carries the last `restoreId` with `restored`, `notRestored` or
  `waitingForAStart`, for an hour after it ends, and nothing else about it, read from the order: `asked`
  on a halted server, which answers it too, is `waitingForAStart`. The reason for `notRestored` is on
  Updates and backups, for an admin.
- **While it is down** the page doesn't say "Lost the connection". After ten minutes it says to look at
  the server. The check compares the backup's ports and names with the present ones: where they differ,
  or the certificate will be new because the keys aren't restored, the question says the page may not
  come back by itself, and which address to open.
- **From away**, the restored settings may have administering from away off (D866). Asked from away, the
  question says that this admin may be locked out until at home.

### 9.4 A new server

The first page offers "Restore from a backup" (D864 §4), and **every one of its calls carries the
setup code**, as making the first admin does. web-restore.md §6.4 calls it the trust of becoming the
first admin, and that trust is the code: without it, anyone on the network could list the backups or
replace the server's data before its owner arrives.

- `POST /setup/backups/places`, `/setup/backups/folder` (D888), `/setup/backups/check`, `/setup/backups/cancel` and
  `/setup/backups/restore`: the code goes in the body, never the address, which logs keep. Each refuses
  once an account exists, checked again as the order is written. A wrong code counts in a limiter of its
  own, and is judged before any file is opened.
- The code is typed on that page once, before the picker opens. A wrong one is said at its field.
- The setup code's file was in the run directory, which every compose file gives the node to read.
  Slice 8 moved it into the core's `restore/`, beside `persistent`, so a node taken over can neither
  make the first admin nor restore.
- There is no own password to ask. After the restore the accounts are the backup's; the setup code's
  file is removed if they hold an admin.

## 10. Security

| Risk | What holds it | Proven by |
| --- | --- | --- |
| A path climbs out of a media folder | The core holds the text to the hello's folders (`libraryFolderOn`), the node opens through `os.Root` and refuses links in the path. The new listing, likeness and walk go through the same two, never a third | Each new route in the table tests of `..`, a link, a trailing slash, a neighbour with the same beginning |
| Someone who isn't an admin learns names | `requireAdmin` and `callableBy(capabilityAdmin)` on every route here; the setup code on §9.4's | The API's own capability test, and one for each setup route with no code, a wrong one, and an account made |
| The restore reads any file on the server | An absolute, clean path whose name has a backup's ending, checked before anything is opened (D888), and §9.2's copy from one checked handle | A relative path, a `.` or `..` step, a NUL, a hidden name, another ending, a link to `secret.key`, a pipe; the same for the keys' file; a file swapped after its check; no database in the run directory |
| A node taken over orders a restore | The order and the copy are in the core's `restore/`. Every compose file gives a node its own folder and `run` alone | An order in the run directory is not read |
| An open session restores | The own password, checked on the server | A restore with none, and a wrong one, writes no order |
| Guessing that password | **`CheckPassword` has no limit today**, unlike signing in. Its callers in `discovery.go` and `accounts.go` have none either. Give it a failure limiter of its own, an instance apart from signing in's and keyed by the person (one key store is bounded and refuses every key once full, so a shared one would let a flood of failed sign-ins block restores), so failures here never lock the person out of signing in. Those callers then need an answer and words for "too many tries" | The limit reached here, then a sign-in that works |
| Guessing the backups password through the server | The same limiter, and one Argon2 run at a time | A burst of tries |
| A planted keys' file that wears the server out | `OpenBackupKeys` takes Argon2id's cost from the file, up to 4 GiB, 64 passes and 255 threads, and a run can't be stopped. That was the command line's, with the server stopped. For every caller, refuse more than 256 MiB, 4 passes or 4 threads; the server itself writes 64 MiB, 3 and 1 | A header asking for 4 GiB is refused before it runs |
| A backup planted in the copies folder | It can hold an attacker's admin account, and what it says of itself proves nothing. **Every backup carries a mark**: an HMAC over its database's SHA-256 and its kind, by a key derived from `secret.key`, needing no password. The snapshot is finished before the archive is written, so both are known in time. Only a mark this server's key opens, or its previous key's, says "This server" in §9.1. The words warn; they don't refuse, or a new machine could restore nothing | A planted one, another server's, and one with its database changed are not called this server's; one of each kind made here is |
| Real keys put beside another database | The backups password opens the real keys whatever lies beside them, which would look like proof. So the keys sealed inside a backup carry the database's SHA-256 as data the seal covers, a second version of the file, and one that doesn't match is refused as `keysNotThisBackups`. Version 1, beside an older copy, has no such tie, is still read, and proves nothing | Real sealed keys beside another database |
| Files in the archive nobody expects | `readArchive` takes any plain name, and one name twice, the last winning, so a check of the first could install the second. Refuse a name given twice, `installation-id`, `persistent.db-wal`, `-shm`, `-journal` and `persistent.db.restoring`. The mark's own file is read and never installed | Each name, and a second `persistent.db` |
| A file made to fill the disk | A bound on each entry and on the whole while unpacking, from the free room; today `extractInto` copies without one | A small archive that unpacks past it |
| Old sign-ins come back | A backup holds the sessions of its day, those ended since among them. As §9.3 makes `persistent.new`, one write revokes, by `grant.kind`: `session`, `cast`, `join`, `api_key`, `adapter` and `issued_secret` (registration and reset links, and device secrets), with the `locator` rows of the sessions. `node` and `relay` stay, and so do a person's own link (`link`) and an invitation (`issued_secret` of scope `invitation`), which a guest comes in by: an admin revokes one again as easily (D890 §1). Only `session`, `link` and `issued_secret` are made today; the others are ruled on so the first of them is not forgotten. A leave for a node to run unconfined stands, as D450 says one does. `locator` references `grant` ON DELETE RESTRICT, so its rows go first. Rule too on the `invitation` and `invitation_link` rows, the `trakt_link` tokens, `realm_key`, `person_key`, the sealed `secret` rows, and `discovery.json` and `own-relay.json` in `persistent/`, and check that nothing else is a credential, and have a test fail on a kind with no ruling. | A session and a reset link, each ended after the backup was made, are still ended; an own link and an invitation are as the backup has them; the node still connects |
| A password or key in a log, a crash or a kept request | `secrets.Value`, `writeOnly`, and neither in the order: the order holds the opened keys sealed by the server's own key. The idempotency store keeps a body's hash, not the body | The canary test, with both passwords |
| Names of what the household keeps in the log | go.md §10: paths and names at DEBUG alone, a folder by its id above that. The search text is never sent | Review |
| A search or likeness wears out the disks | §5's and §6's bounds, one page at a time on a node, no further read once its request has gone | A walk over a folder that never answers, asked twenty times, leaves one read waiting, not twenty; a slow folder leaves the root's other reads going |
| Cross-site requests | Nothing new: the same authorization header and idempotency keys as every call | |

## 11. The build

Each slice ends usable, with its tests, `make spot`, and the interface checklist where it shows
something. A slice is a branch or a set of commits as the lead sees fit. Sizes are relative.

| Slice | What | Size | Needs |
| --- | --- | --- | --- |
| 0 | The new decision, web-restore.md's §3 to §7 edited (its §4's "removed, whatever the outcome" and "A wrong order cannot loop", and its §7's test of the order removed, give way to §9.3's states; its §5 seals the keys as today, which §10's binding makes a second version of; the first is still read), this file in place | S | |
| 1 | §4: the listing's additions, `GET /nodes`' `roots`, the protocol raise | M | 0 |
| 2 | §3 without evidence and search, §8, used by "Add a folder" and "This folder moved…" with today's check behind it; `Choose` stays for the create form alone | L | 1 |
| 3 | §7: libraries over several machines, and the form; `Choose` and its tests' behaviours move or go, each named in the commit | M | 2 |
| 4 | §5: likeness, refusals, and the move's one question | M | 2 |
| 5 | §6: search | M | 2 |
| 6 | web-restore.md's server half: names, sealed keys inside, the order, the halt, and §9.2 and §9.3 here; in this order: `CheckPassword`'s limit; the Argon2 cap, the refused names and the unpacking's bounds; the order with all its states, the swap and what ends, together, for the command line; the names, the mark and the sealed keys; the server's start and halt; the endpoints | XL | 0 |
| 7 | §9.1: the restore's question and page | M | 2, 6 |
| 8 | §9.4: a new server | S | 7 |
| 9 | §12: Browse drawn from the set, with its path field and search; `file-browser.tsx` goes | M | 2, 5 |

Slices 4 and 5 don't depend on each other. Slice 6 can go beside 2 to 5.

**Slice 6 stands at** (2026-12-30): built are `CheckPassword`'s limit; the Argon2 cap, the refused
names and the unpacking's bounds; the order with all its states, the swap and what ends, for the
command line; the names, the mark and the keys sealed inside; `Ask`, which writes a request's order
with its keys sealed by `secret.key` for its `restoreId`; a start that halts, not exits, on an order it
must not pass; `GET /health`'s `restore`; the four endpoints of §9.2, the check reading a private
copy whose database is unpacked into `restore/`, never the run directory, and the copy's lifetime
(removed on Cancel, on refusal, ten minutes after its check, and at a start no order names; one
check at a time, a new one ending the one before); the exit a supervisor restarts on after `Ask`
(web-restore.md §4.5) and, where none does, the halt that answers only `/health` and the waiting
words, tested end to end; and §9.3's answers in the check, `isReachChanged`, `restoredAddress`,
`isCertificateNewWithoutKeys` and `mayLockOutFromAway`. Not built: the web's showing of §9.3's
answers.

**Slice 8 stands at** (2026-12-30): the server half is built. The four endpoints of §9.4 are the
admin's restore behind the setup code instead of a session; the code is checked under a limiter of
its own with one key for the whole server (before the first admin there is nobody to count by, and a
key for each network would give guesses from many addresses each a limit of their own), and the order
is written under the lock that making the first admin takes, the setup code removed with it, so no
first admin can be made before the restart. At the next start, a restore that brought any account,
admin or not, leaves no setup code, as a start always has; one that brought none is given a new one.
The setup code's file is in `restore/`. Not built: the first page's "Restore from a backup".

**Documentation goes with its slice:** `internal/core/backup/doc.go` says a restore is "never an
endpoint" (6); `backup-restore.md`'s "Restore" and
`docs/users/install.md`'s command lines change with the command (6); `docs/users/install.md`, `setup-problems.md` and `safety-in-detail.md` tell people how to
restore (7); ui.md's catalogue, rules 6 and 16 (2, 7).

**Existing tests change with the behaviour they hold**, not weakened: `file-browser.test.tsx` and
`file-browser.browser.test.tsx` hold D539 §4 and §5, which slice 0 amends. Their commit carries
`Test-Weakened:` with that reason where the gate asks. `ui-gallery-files.tsx` draws `FileBrowser`, not
`Choose`, and stays.

**Tests beyond each section's own:**

- `file-picker-path.ts` and `file-picker-search.ts` by tables: every row of §3.3 and §6, with one
  machine and with several, a machine named `z`, one name the beginning of another, a folder with a
  colon, a space, a hyphen or a trailing space in its name.
- The reducer: up and down with levels of one choice skipped, a folder gone, a machine that goes away
  and comes back, a late answer to an older move.
- In a browser, at 360px, 1280px and a television's 960 × 480: the checklist's walk; focus after each
  move of §3.2; a double-click on a folder opening one level; leaving the path field by each button;
  Back and Escape at each layer.
- On the server: a listing of 20,000 files; two asks of one folder with different choices; the walk's
  cursor when its folder has gone, at every page size from one, against the walk in one page; a folder
  that takes longer than a page to list; a given folder inside another; a name that is not UTF-8; a
  disk waking after 12 seconds by the fake clock.
- The restore, end to end on a generated instance: the right one, a wrong password at each field, the
  file changed after the check, §9.3's stops and refusals at every step, a backup of another port, and
  an unsupervised server.

**For the owner to walk**, as verification-queue items, since only a device can say: on a Fire TV the
path and search fields with Silk's keyboard, Done, and Back at each layer; on a phone the sheet with
its keyboard up; with a screen reader, a folder opened and a search; a restore on a NAS from the
copies folder, and one on Windows.

**Work found at the check of 2026-12-29**, which the slices above hold though their rows don't name it:

- Slice 1: `isStillWaiting` is told apart from a node gone by the core's own deadline
  (`listCtx.Err()`), since both reach `notAnswering` in `Folders` today. `includesCounts` joins
  `folderListings`' key with `includesFiles`, as the node counts inside the shared read.
- Slice 2: `Choose` has users beyond the two tests named: `folder-choosing.ts`, `node-folders.ts`
  (`useChooserFolders`), `file-browser-wheel.browser.test.tsx`, `file-browser-path.browser.test.tsx`
  (Go to…) and `repoint-root.test.tsx`; they keep working until slice 3. Container queries can't read
  a token (`tokens.css`), so §3.1's widths are written literally. "Safari moves no focus to a pressed
  button" goes in `idiosyncrasies.md` with its workaround. A press outside, Escape and Back all reach
  `onClose`, so "does nothing while busy" is one guard there.
- Slice 3: `onAConnectedNode`'s other callers in `create-library.tsx`; `Create`'s
  `forgetRootsNowWithin` and `admin.Create`'s scan requests, which take one node id; `systemvideos`
  goes through `CreateSystemLibrary`. The schema already holds a library's folders on several nodes
  (migration 0117).
- Slice 5: "one page at a time on each node" is a gate of the core's own, and "a finished read's answer
  kept" a cache of the node's own; neither exists. The walk leaves out what the scan's count does
  (`IsSkippedFolder`), not only `IsSystemFolder`.
- Slice 6: the keys sealed inside a backup (D864 §2) aren't built, and the keys' file is at version 1;
  `ExtractBackupDatabase` takes the folder to write into; the migration runner's snapshot goes where
  its `Directories.Backups` says, so making `persistent.new` passes one naming `restore/`;
  `ReadFileBeside` gains a bound; `persistentFileNames` is `instancedir`'s, so `persistent.new` is made
  there; `orpheum restore --cancel` is new; `restore/` is refused unless on `persistent`'s filesystem,
  as a custom `persistent_dir` may put its parent elsewhere; the `restoreId` that `/health` gives is
  random.

**Not in this work:** making or deleting folders, uploading, choosing several at once, remembered
favourites, a Windows node, node names.

## 12. One set of file widgets (D881 §3)

The picker and Browse, the library's file view (`library-folders.tsx`), are drawn from one set of
widgets, as `FileBrowser` draws Choose and Browse today. What §3 builds for the picker is that set:

| Widget | Both | The picker adds | Browse adds |
| --- | --- | --- | --- |
| The bar | ‹, the editable path field (§3.3) and the magnifier. No crumb bar in either | | |
| The rows | One row part: folders then files, natural order, `<bdi>` and the control-character mark, a state | | Its details: a video's title and year, length, how far in, watched; its ⋯ menu |
| The states | Every state of §3.4 that its source can have | Refused, evidence | |
| Input | §3.2's table and the live region | The foot and its button | Play |
| The side panel | One part | The evidence | The row focus rests on, as today |
| Search | §6's client half, matching and order | Folder names from the node's walk | Folder names from the library's own places in the core's database, a page at a time (`GET /libraries/{id}/folder-names`): no disk is read |
| The source | A host: `list`, and `folders` for search | `PickerHost`, a machine | A library host, its folders on their machines |

- A row's details stay Browse's: the picker's rows have no size, date or count (§2).
- A path in Browse is written as §8 writes it, so one shown there can be pasted into the picker and the
  other way about.
- Slice 2 builds the set with the picker, and Browse moves onto it in a slice of its own after slice 5,
  with search; `file-browser.tsx` then goes. D539 §5 still holds for Browse.
