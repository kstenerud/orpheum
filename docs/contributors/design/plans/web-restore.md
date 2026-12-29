> **ABOUTME:** The plan for restoring a backup from the web client (D863, D864): choosing on the
> server a backup that holds its keys sealed inside it, the optional password and its warning, how a
> running server restores (a restart, or a halt where nothing restarts it, that applies it before the
> database opens), a new server's first-page restore, and the backups' names. Waits on the file
> picker, whose plan (file-picker.md §9) now holds what the person does and the restore's swap.

# Restoring from the Web

- **Status:** AGREED — 2026-12-26, at the owner's request (D863: *"we start off with a plan"*).
  Nothing built. §6's questions answered by the owner the same day (D864), and the plan as it
  stands agreed (*"Agreed on the design. The file picker design will follow later"*). Its build
  waits on the file picker, which the owner designs ([file-picker.md](file-picker.md)). The
  owner's picker design (2026-12-29, D881) replaces §3, changes §4 and §5, and adds to §7: its §9
  says what the person does and how the restore is made whole and swapped in; this plan keeps the
  restart, the halt and the names.
- **Depends on:** [backup-restore.md](backup-restore.md) (the backups and `orpheum restore`, built),
  [file-picker.md](file-picker.md) (planned; its §9 amends this one).
- **Decisions:** [D863](../../decisions/working-notes.md) (this) and
  [D864](../../decisions/working-notes.md) (the answers to §6, amending D863 §1's pair), amending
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

Replaced by [file-picker.md](file-picker.md) §9.1 (D881): the picker opens in the backups folder,
**Use this backup** reads the one file, and one question, "Restore this backup?", says what it is,
who made it (as far as its mark proves), what it holds and what the restore does, with the keys'
password and the admin's own. Who may (an admin, at home, or away while administering from away is
on, D860, typing their own password again, D864 §3) and the warning without the keys' password
stand as D864 decided; the words are §9.1's.

## 4. How a running server restores: a restart

`Restore` must not run under a live database, so the server does it at its next start:

1. **The request checks everything first**: `MakePlan` on the chosen backup and, given a password,
   `OpenKeys`. A failure answers the request, and nothing changes.
2. **The server writes a restore order** into `restore/`, beside `persistent/` (file-picker.md
   §9.3), not the run directory, which a node can write: the order's state, a random `restoreId`,
   the copy's SHA-256, and the keys already opened, sealed by the server's own key, never the
   password. `orpheum restore` writes one too, and one code carries out both. Then it
   stops as at a shutdown, and exits with a status that asks its supervisor to start it again.
3. **At the start, before the store opens**, a restore order is carried out by its states
   (file-picker.md §9.3: `asked`, `making`, `swapping`, `swapped`, `done`): the backup is made
   whole as `persistent.new` beside the live data and then swapped in, so a power cut leaves the old
   or the new, never a mix. An order found `making` is not tried again; one found `done` stays until
   the next takes its place. A restore that fails leaves the old instance standing and is said on
   Updates and backups at the next sign-in.
4. **Where nothing restarts the server (D864 §5),** the restore is still allowed. The page warns
   before it confirms: *"Nothing starts this server again by itself: once it stops, start it again
   by hand to finish the restore."* The server then writes the order and **halts**: everyone
   watching is stopped, the database is closed, and every page and request is answered only with
   *"The server is waiting to be started again to finish restoring a backup"*, until a person
   restarts it. The restore page, reloaded, shows the same.
5. **How the server knows which:** whatever runs it says so (the container images and the service
   units set a flag that they restart it on that exit); a server not told so halts, the safe
   assumption. The compose files say `restart: unless-stopped`; the Mac's launcher and any service
   unit are checked in the build.

An order cannot loop: each state is a whole file, synced before what follows, and none is tried
twice (file-picker.md §9.3).

## 5. Names that say what a backup is and when it was made (D863 §4)

Proposed, for the owner:

| Kind | Today | Proposed |
| --- | --- | --- |
| The hourly one | `backup-20261226T140000Z.tar.gz` | `orpheum-backup-2026-12-26-1400-hourly.tar.gz` |
| An admin's | `backup-20261226T140000Z.tar.gz` | `orpheum-backup-2026-12-26-1400-by-admin.tar.gz` |
| Kept by a restore | `pre-restore-20261226T140000Z.tar.gz` | `orpheum-backup-2026-12-26-1400-before-restore.tar.gz` |
| Its keys | `orpheum-keys.sealed`, one per folder | sealed inside each backup (D864 §2) |

- The time is the server's local time, which a person reads, with the zone written inside the
  backup; today's names are UTC.
- Agreed as proposed, in local time (D864 §1).
- **The keys go inside each backup** (D864 §2), sealed as `orpheum-keys.sealed` is today, by the key
  Argon2id made from the admin's chosen password and kept as the secret `BackupKeysKey`, so sealing
  needs no one and no Argon2id run per backup. Until an admin chooses that password, a backup holds no
  sealed keys, and its restore warns as a restore without the password does. An admin's own backup
  with the box ticked still holds the keys themselves, as today.
- The keys sealed inside a backup are a **second version** of the sealed file, which also seals the
  backup's database SHA-256, so real keys put beside another database are refused as
  `keysNotThisBackups` (file-picker.md §10). The first version, an older copy's
  `orpheum-keys.sealed`, is still read, and proves nothing of the database beside it.
- The server still reads the old names, and an older copy's `orpheum-keys.sealed`, so a backup made
  before the change restores.

## 6. The owner's answers (D864)

1. **The names** of §5, in local time: agreed.
2. **The keys:** sealed inside each backup, so it is always one file, not a pair.
3. **Who may restore:** an admin, at home or away while administering from away is on, who types
   their own password again: agreed.
4. **A new server's first page offers "Restore from a backup"** before any account exists: yes. Then
   whoever reaches the page first may restore, the same trust as becoming the first admin; the
   password for the keys is asked there as on Updates and backups.
5. **Where nothing restarts the server:** allowed, with a warning, then halted until restarted (§4).

## 7. The build, once answered

Where it stands is file-picker.md §11's "Slice 6 stands at": the names, the keys sealed inside, the
order and its states, the order a request writes, the halt at a start and `/health`'s status are
built; the restart after a request's order, the unsupervised halt and the endpoints are not.

- The file picker and its endpoints over the core's own folders: file-picker.md §9.2
  (`GET /backups/files`, `POST /backups/restore/check`, `POST /backups/restore`,
  `DELETE /backups/restore/check/{checkId}`), built in its slices 5 to 8.
- The restore order and its states (file-picker.md §9.3), the start's carrying it out, the exit
  status the supervisors restart on, the flag that says one does, and the halted state.
- What file-picker.md §11 found unnamed: a folder to extract the backup's database into, a
  `Directories` whose backups are `restore/`, a bound on `ReadFileBeside`, `persistent.new` made in
  `instancedir`, `orpheum restore --cancel`, a check that `restore/` is on `persistent`'s
  filesystem, `CheckPassword`'s own limiter.
- The keys sealed inside each backup and the new names, the old names and keys' file still read.
- The restore page and its warnings; the first page's "Restore from a backup".
- Tests: a restore order carried out at the start through each of its states, and a crash in each
  ending in the old data or the new, never a mix and never neither (file-picker.md §9.3; the swap
  model with its writer between starts); a wrong password changes nothing; no password warns and
  restores the rest; an order found `making` not tried again; the old names and
  an old copy's keys' file still restore; an unsupervised server halts and answers only its waiting;
  a browser test of the warnings' buttons. A device check (a VQ item) of a restore on the
  Windows compose file.
