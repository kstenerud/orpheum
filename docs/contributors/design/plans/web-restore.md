> **ABOUTME:** The plan for restoring a backup from the web client (D863): choosing a backup and
> its keys' file as a pair on the server, the optional password and its warning, how a running
> server restores (a restart that applies it before the database opens), the backups' names, and
> the questions left for the owner. Waits on the file picker (file-picker.md).

# Restoring from the Web

- **Status:** SKETCH — 2026-12-26, at the owner's request (D863: *"we start off with a plan"*).
  Nothing built. Its build waits on the file picker, which the owner designs
  ([file-picker.md](file-picker.md)), and on §6's questions.
- **Depends on:** [backup-restore.md](backup-restore.md) (the backups and `orpheum restore`, built),
  [file-picker.md](file-picker.md) (owed).
- **Decisions:** [D863](../../decisions/working-notes.md) (this), amending
  [D861](../../decisions/working-notes.md) §4's "a restore of the keys' file is the command line's
  alone"; it applies [D242](../../decisions/working-notes.md) §5 (a backup is a tarball of the
  persistent directory), [D181](../../decisions/working-notes.md) (an older backup is migrated) and
  [D860](../../decisions/working-notes.md) (where an admin administers from).

## 1. Why

Beta testers need an easy way to restore (the owner, 2026-12-26). Today only `orpheum restore`
restores: at a shell on the machine, with the server stopped, the keys' password typed on its first
line of input. A beta tester on Windows or a NAS has no such shell to hand.

## 2. What exists

- **The backups folder** (the instance's `backups/`): `backup-<time>.tar.gz`, one an hour when
  something changed, thinned to so many hourly, daily and weekly (D305 §2); an admin's own from
  Updates and backups, holding `secret.key` only when the box is ticked; `pre-restore-<time>.tar.gz`,
  kept by a restore of what it replaced; and the migration runner's database snapshots. `<time>` is
  `20261226T140000Z`.
- **The copies folder** (`start --backup-copies`, D594, D595): each backup copied whole, without the
  keys, and **one** keys' file beside them all, `orpheum-keys.sealed`, sealed by a key Argon2id makes
  from the password an admin chose, rewritten at every copy (D861 §4).
- **The restore itself** (`internal/core/backup`): `MakePlan` checks a backup and says what it will
  overwrite, changing nothing; `Plan.OpenKeys` opens the keys' file with the password, a wrong one
  refused before anything changes; `Restore` keeps what it replaces and writes the backup in, and
  refuses while the server runs. An older backup is migrated at the next start.

## 3. What the person does

1. **Admin → Updates and backups → Restore a backup…** opens the file picker in the backups folder.
   The copies folder is one step away, and the person can browse the server's other folders for a
   backup put there by hand (a USB disk). Nothing is uploaded (D863 §3).
2. **They choose a backup, or its keys' file; either chooses the pair** (D863 §1). The picker shows
   the pair as one row with what it is and when it was made (§5), and whether its keys' file is
   there.
3. **The restore page says what it will do**, from `MakePlan`'s plan in words a person reads: the
   backup's date, that what is there now is kept first and where, that an older backup is brought up
   to date. Then it shows the **password** field for the keys.
4. **With a password**, the server opens the keys' file at once; a wrong password is said at once and
   nothing changes.
5. **With none**, the page warns, before anything changes: *"Without the password, saved passwords
   and keys (for TMDB, Trakt and the like) won't be restored: you'll enter them again. The server also
   gets a new certificate, so devices may ask to trust it again."* Its buttons are **Restore anyway**
   and **Enter the password**. (Words are a draft; the interface standard's checklist applies.)
6. **Restore** confirms once more ("The server restarts and is back in about a minute; everyone
   watching is stopped"), then the server restarts and restores (§4). The page waits for it and says
   when it is back; the person signs in again if the backup's accounts differ.

## 4. How a running server restores: a restart

`Restore` must not run under a live database, so the server does it at its next start:

1. **The request checks everything first**: `MakePlan` on the chosen backup and, given a password,
   `OpenKeys`. A failure answers the request, and nothing changes.
2. **The server writes a restore order** into its run directory: the backup's path, the keys' file's
   path, and the keys already opened, sealed by the server's own key, never the password. Then it
   stops as at a shutdown, and exits with a status that asks its supervisor to start it again.
3. **At the start, before the store opens**, a restore order is carried out by the same `Restore`
   as `orpheum restore`, and removed, whatever the outcome. A restore that fails leaves the old
   instance standing (it was kept first) and is said on Updates and backups at the next sign-in.
4. **Every way the server is run must start it again after that exit:** the compose files say
   `restart: unless-stopped`; the Mac and any service unit must be checked (§6, question 4).

A wrong order cannot loop: it is removed before the restore runs.

## 5. Names that say what a backup is and when it was made (D863 §4)

Proposed, for the owner:

| Kind | Today | Proposed |
| --- | --- | --- |
| The hourly one | `backup-20261226T140000Z.tar.gz` | `orpheum-backup-2026-12-26-1400-hourly.tar.gz` |
| An admin's | `backup-20261226T140000Z.tar.gz` | `orpheum-backup-2026-12-26-1400-by-admin.tar.gz` |
| Kept by a restore | `pre-restore-20261226T140000Z.tar.gz` | `orpheum-backup-2026-12-26-1400-before-restore.tar.gz` |
| Its keys | `orpheum-keys.sealed`, one per folder | the backup's name with `.keys` for `.tar.gz` |

- The time is the server's local time, which a person reads, with the zone written inside the
  backup; today's names are UTC.
- **A pair needs a keys' file per backup.** Today one keys' file stands for every copy. Proposed: each
  backup, and each copy, gets its own `.keys` beside it once an admin has chosen a password, so a
  pair is two files of one name. Keys change seldom, so most are alike; each is a few kilobytes.
- The server still reads the old names, so a backup made before the change restores.

## 6. Questions for the owner

1. **The names** of §5: the words, and local time over UTC.
2. **A keys' file per backup** (§5), in the backups folder as well as the copies folder.
3. **Who may restore, and from where.** Proposed: an admin, at home, or away only while
   administering from away is on (D860), who types their own password again first, as a restore
   replaces every account.
4. **A new server's first page:** does it offer "Restore from a backup" before any account exists
   (the case of a machine that died)? Then anyone at home who reaches the page first could restore;
   today the first person there becomes the admin, which is the same trust.
5. **Where the server cannot restart itself** (a Mac run by hand, a service unit without restart), is
   the restore refused with a message, or left for the person to start the server again?

## 7. The build, once answered

- The file picker (file-picker.md), its listing a new admin endpoint over the core's own folders
  (`internal/core/instancedir` reads them; the node's `/nodes/{name}/folders` reads the node's).
- `POST /backups/restore` (plan and check), the restore order, the start's carrying it out, and the
  exit status the supervisors restart on.
- The keys' file per backup and the new names, the old still read.
- The restore page and its warning.
- Tests: a restore order carried out at the start and removed; a wrong password changes nothing; no
  password warns and restores the rest; the order removed when its restore fails; the old names still
  restore; a browser test of the warning's buttons. A device check (a VQ item) of a restore on the
  Windows compose file.
