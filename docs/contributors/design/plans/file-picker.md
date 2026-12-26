> **ABOUTME:** A placeholder for the file picker the owner is to design (D863 §5): what the
> restore from the web (D863, D864) needs of it, and what today's folder chooser does. The design is the owner's.

# A File Picker

- **Status:** UNSPECIFIED — 2026-12-26. The owner: *"This would also require a file manager, and our
  current one is crap. … A file picker plan is also owed, which I'll design later in claude
  design."* Nothing designed here; this records what is known to be needed.
- **Needed by:** [web-restore.md](web-restore.md) (D863).
- **Today's:** the library folders' chooser, `web/apps/web/src/file-browser.tsx` and
  `file-browser-choose.tsx`, which lists a media machine's folders (`GET /nodes/{name}/folders`).

## What the restore needs of it

- **Opens in a given folder** (the backups folder), with others one step away (the copies folder).
- **Browses the server's own folders**, not only a media machine's, and shows **files** as well as
  folders, narrowed to the kind asked for.
- **Shows each backup as one file**, its keys sealed inside it (D864 §2), and says whether it holds
  them.
- **Says what each file is and when it was made**, and its size.
- **Chooses; never uploads.**
- Works with a remote on a television as well as a mouse and a keyboard (ui.md).

## Questions the design answers

- Whether the library folders' chooser is replaced by it.
- What it shows of a folder the server cannot read.
