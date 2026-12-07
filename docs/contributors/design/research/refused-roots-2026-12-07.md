> **ABOUTME:** A library folder its media node refuses: what the admin is told, which asks still
> reach the node, and what the logs say, with the two leftovers of the log proposal E1 (a path
> inside an error's text, a path at WARN). Research inventory rows R24 and R31.

# Refused Roots: What the Admin Is Told and What the Log Says

- **Status:** PROPOSED — 2026-12-07. Read from the code on that day; **staging's own state (the
  NUC7's `values.toml`, libraries 3 and 4) was not examined.** Nothing is built.
- **Inventory:** [research-inventory-2026-12-07.md](research-inventory-2026-12-07.md) R24 and R31.
  The log proposal is [proposals-2026-12-02.md](../plans/proposals-2026-12-02.md) §E1; its "Built"
  notes name both leftovers.

## 1. Recommendation

- **R24 is staging's data, and the code already says so where it was asked to.** Staging's
  libraries 3 and 4 keep a folder no root of the node holds. The Libraries page and a library's
  own page already show "This folder is not available to the media node" for such a folder
  (`RootWarning`), the schedule asks no scan of it, and its films saying "Cannot be played" is the
  intended answer (D241 §2). Retire the two libraries or give the node the root: the owner's or
  the lead's call on staging, no code.
- **One code fault remains:** a scan a **person** asks for (Scan on the library, a rescan, an
  approval of removals) does not skip such a folder, so the node is asked, refuses, and two WARN
  lines with the path follow. Skip it there as the schedule does, and say "not available to the
  media node" in the answer. **S.**
- **R31, the E1 leftovers:** the node's refusal errors carry the folder's path into `err` at WARN
  and into the job's error text, and the byte server's `foldersListRefused` logs the path at WARN.
  Move each path to a DEBUG line beside its id, as the core's `folderOutsideRoots` already does.
  **S.**

## 2. The questions

1. R24: why do staging's libraries 3 and 4 keep a root the node is not given, and should a library
   whose folder its node refuses say so on the Libraries page rather than at each film?
2. R31: which E1 leftovers remain: a path inside an error's text, and `foldersListRefused` at WARN.

## 3. Today's code

### 3.1 How a folder becomes "not given", and what the admin sees

- A node's hello names its roots. `internal/core/nodes/enrol.go:178-196` `markRootsNotNamed` calls
  `Scans.MarkRootNotNamed` for each live library folder no named root holds
  (`internal/core/library/places.go:164-187`): the folder becomes an unavailable place with
  `causeNotNamed`, logged once at INFO (`folderNotGiven`). A hello naming it again calls
  `MarkRootNamed` (places.go:189 on), which asks its scan.
- `notGivenFolders` (`availability.go:113-122`) reads those places. `sayHowRootIs`
  (`admin.go:233-284`) sets the API's `RootBody.IsNotGivenToNode` (`internal/core/api/libraries.go:37-39`,
  :422).
- The web shows it: `web/apps/web/src/root-warning.tsx:22-23` renders `warning.folderNotGiven`
  ("This folder is not available to the media node", `locales/en-warning.ts:14`) with "The System
  page lists it, with what fixes it." for the admin. `RootWarning` is on the Libraries page
  (`libraries.tsx:114`) and a library's page (`library-manage.tsx:112`).
- A film under it fails at once and says so (places.go:164-169), which is the walk's "Cannot be
  played".

So the second half of question 1 is already built: the Libraries page says it. Whether staging's
two libraries show the warning today was **not checked on staging**; the API sets the field only
after a hello has marked the folder, which a node restart since the change of `values.toml` will
have done.

### 3.2 Which asks still reach the node

- **Skipped:** the schedule's due scans (`schedule.go:62-99` `QueueDue`, `notGiven[root]` at :85)
  and its rescans of unavailable places (`RescanUnavailable`, :124-130). The comment at :62-65 says
  why: the refusal was "warned of twice by the node and once by the core, about every 16 minutes
  (staging, 2026-11-13)".
- **Not skipped:** `Admin.rescan` (`admin.go:524-545`) checks only that the node is connected
  (`ConnectedNodeRoots`). It serves `Scan` (:322-330, the library's Scan button), the read-again and
  discard paths (:351), the approval of removals (:415) and the forgetting of a mount (:457). Each
  asks the node, which refuses.
- A library's creation (`admin.go:183`) is guarded earlier: `libraryFolderOn`
  (`libraryfolders.go:174-186`) refuses a folder no root holds. A folder becomes not given only
  later, when `values.toml` changes.

The walk's "the core logs a refused listing for each scan" fits a person's scan; the schedule's
scans should not reach the node. Which asked the scans on staging was **not traced** in its logs.

### 3.3 What the logs say on a refusal

- **Node, listing:** `internal/node/agent/listing.go:94-98` `runList` logs `listingRefused` at WARN
  with `rootId` and `err`. The `err` is `mediaRootOf`'s (:24-35): `fmt.Errorf("%w %s", errNotGiven,
  rootPath)`, so **the path is in the WARN line**, against E1. The answer's `Refusal` is
  `err.Error()` too (:98; `internal/nodeproto/listing.go:52-53`).
- **Node, unreadable folder:** `folderListedUnreadable` (:88-92) logs `err` from `mediaRootOf`'s
  "the library folder %s: %w", or from `confine` (`internal/node/confine/mediaroot.go:39-157`:
  "media root %s", "open folder %s", "stat %s", "list %s"). Path at WARN. (go.md §10 allows
  `mediaRootOpenFailed`'s path, per the E1 notes; these two are not that line.)
- **Node, examining:** `examiningRefused` (:124-127), the same pattern, and its `Refusal`
  (nodeproto/listing.go:126-127).
- **Core:** `internal/core/library/scans.go:660-670` `takeRecords` fails the job with
  `jobs.MarkPermanent(fmt.Errorf("refused %s: %s", answer.about, answer.refusal))`, so the path is
  in the job's error text, which the Jobs page (`jobs.tsx`) shows; whether it shows a failed job's error text was not checked. Where the core logs a failed
  job's error was **not located** in this pass.
- **Byte server:** `internal/node/byteserver/folders.go:25-35` `serveFolders` logs
  `foldersListRefused` at WARN with `"path", path` and answers 404. This is the folder chooser's
  call when an admin types or picks a folder.

The precedent for the fix is the core's `folderOutsideRoots` (`libraryfolders.go:174-186`): WARN
naming only the node, the path and the node's roots on a DEBUG line.

## 4. Options

### R24

1. **Skip not-given folders in `Admin.rescan` too** (recommended), with the answer saying so: the
   Scan button's count says "1 folder not available to the media node" rather than counting an ask
   the node will refuse. One more `notGivenFolders` read per person's scan. A test: a person's Scan
   of a library whose only folder is not given asks no listing.
2. Leave it: a person's scan is rare, and the WARN lines are the node's honest answer. The job's
   failure then sits on the Jobs page as "refused …", which says the same as the warning sign less
   clearly.

### R31

1. **Errors carry no path; the path goes to DEBUG** (recommended). `mediaRootOf` returns
   `errNotGiven` bare (the caller has `rootId`), and `runList` and the examiner log the path on a
   DEBUG `folderIs`-style line; `foldersListRefused` drops `path` at WARN and logs it at DEBUG,
   as `folderOutsideRoots` does. The `Refusal` sent to the core keeps the path: it is the node's
   answer, not a log line, and the core needs no path to act on it, but a job's error naming the
   folder is what an admin reading the Jobs page wants. A test per line that its WARN record holds
   no path.
2. **Wrap the confine errors** too, so `folderListedUnreadable` carries no path. Wider (every
   `confine` error), and go.md §10 already allows the path of an open failure; recommended only if
   the owner reads §10's exception narrowly.

## 5. Sizes

| Change | Size |
| --- | --- |
| R24: `Admin.rescan` skips not-given folders and says so | S |
| R24: staging's libraries 3 and 4 retired, or the root given | data, no code |
| R31: `listingRefused`, `examiningRefused`, `foldersListRefused` with no path at WARN | S |
| R31 option 2: `confine` errors without a path | M |

## 6. Questions for the owner

1. **Staging's libraries 3 and 4.** Retire them, or give the NUC7's node the root again? They are
   a working example of the warning sign, which is a reason to keep one.
2. **A person's scan of a not-given folder.** Skip it and say so (recommended), or let the node
   refuse it?
3. **A refusal's text on the Jobs page.** Keep the folder's path in a job's error (recommended; it
   is not a log line), or replace it with the folder's id?
4. **go.md §10's exception.** Does it cover `folderListedUnreadable` (an unreadable folder's open
   failure), or only `mediaRootOpenFailed`?
