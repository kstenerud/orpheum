// SPDX-License-Identifier: AGPL-3.0-or-later

// Package secrets holds the third-party secrets the server must present to someone else: the TMDB
// key, the OpenSubtitles login, the DNS provider token and the TURN shared secret. Each
// is sealed with XChaCha20-Poly1305 under secret.key, which never enters the database, and bound
// to its row's identity as associated data.
//
// In Go a secret is a Value. Its String, GoString, Format, MarshalJSON, MarshalText and LogValue
// all emit "[redacted]"; the only accessor is Reveal.
//
// # Invariants
//
//   - Imports nothing from internal/node, never os/exec, and no image or media parser. Enforced by
//     the depguard rule core-boundary, and transitively by TestArch_CoreNeverImportsNode and
//     TestArch_CoreNeverExecs.
//   - Opens no file and walks no directory; files are internal/core/instancedir's. Enforced by the
//     forbidigo rule tagged [core-fs].
//   - Imports no database/sql or SQLite driver; it calls internal/store. Enforced by the depguard
//     rule sql-only-in-store and TestArch_OnlyStoreImportsDatabaseSQL.
//   - Only provider clients call Value.Reveal. Enforced by the forbidigo rule tagged [reveal],
//     whose path exceptions name the permitted packages.
//   - Only this package reads or writes the secret table. Enforced by the forbidigo rule tagged
//     [sealed-secret] (the generated queries are named *SealedSecret*, standards/sql.md).
//   - Nothing that prints, logs or serialises a Value shows it. Enforced by
//     TestValue_NeverShowsItsContents; across the whole server, by the canary test
//     TestCanary_ASecretAppearsNowhereButAsCiphertext in cmd/orpheum.
//   - Every secret is the server's (D224 §9). A sealed value opens only in its own row: its name
//     is its associated data, in the form rows sealed when a user's secret was possible used, so
//     they still open. Enforced by TestStore_ASealedValueCopiedToAnotherRowDoesNotOpen.
//   - A row sealed under another key reads as "needs re-entering", not as an error, and nothing
//     else is lost. Enforced by TestStore_AnotherKeyMarksSecretsNeedingReentry.
//   - A bound value, sealed for one row of another table (a person's own link, discovery-core.md
//     K7), opens only for that row's identity under the key it was sealed with, never as a server
//     secret or another row's. Enforced by TestStore_ABoundValueOpensOnlyForItsRowUnderItsKey.
//   - A provider's token for one person (Trakt's, D610) is sealed and opened as a Value
//     (SealBoundValue, OpenBoundValue), so it is plain text only here and in its provider's client.
//     Enforced by TestStore_ABoundValueOpensAsAValueThatNeverPrints and the forbidigo reveal rule.
//   - A rotation of secret.key stopped at any point leaves every value opening under the key the
//     next start loads: all under the old key until its one transaction commits, all under the new
//     one after. The new key is kept as secret-pending.key before the transaction, secret.key is
//     replaced only after it, and the next load settles a stopped rotation by whether the database
//     holds any value under the pending key. Enforced by
//     TestRotation_StoppedAnywhereLeavesEveryValueOpenUnderOneKey and
//     TestRotation_AFailedTransactionKeepsTheOldKey.
//   - A rotation never strands a value under the key it replaces: a user's secret sealed under it,
//     which this release cannot re-seal, refuses the rotation, and nothing changes.
//     TestRotation_RefusesWhileAUsersSecretIsSealedUnderTheKey.
//   - Every table that keeps bound values is re-sealed by a rotation, through its BoundTable, which
//     cmd/orpheum's sealedKeyFile lists: a package that seals a value for its row (SealBound,
//     SealBoundValue) has its table there. TestArch_EveryValueSealedUnderTheKeyIsRotated.
//   - The keys' file beside the backup copies opens with the password an admin chose for it and no
//     other, and is refused when altered, its header too; the server keeps the key Argon2id made from
//     the password, as the secret BackupKeysKey, never the password (D861 §4).
//     TestBackupKeys_OpenOnlyWithThePasswordAndRefuseAFileAltered.
//   - A keys' file asking Argon2id for more than 256 MiB, 4 passes or 4 threads is refused before
//     the derivation runs, for every caller (file-picker.md §10).
//     TestBackupKeys_AFileAskingTooMuchOfArgon2IsRefusedBeforeItRuns.
//   - The keys sealed inside a backup open only for the database whose SHA-256 they were sealed
//     with (D864 §2). TestBackupKeysFor_OpenOnlyForTheDatabaseTheyWereSealedFor.
//   - A backup's mark, made by a key derived from secret.key's, is this server's for one database
//     and one kind alone (file-picker.md §10). TestBackupMark_IsThisServersForItsDatabaseAndKindAlone.
//   - The keys a restore's order carries open only under secret.key for that order's id, never for
//     another order's, another key's, an altered copy or a bound value
//     (web-restore.md §6). TestRestoreKeys_OpenOnlyUnderTheirKeyForTheirOrder.
//
// # Read before changing
//
//   - D194: the whole design, and its canary test.
//   - D74: bug reports carry no secrets.
//   - D16, as amended by D224 §2 and §7: OpenSubtitles' API key is the application's, in the
//     source; every secret this package seals is the server's (D224 §9).
//   - D190: the canary test must first be seen to fail against a leaking handler.
//   - docs/contributors/design/plans/auth.md.
//
// # Where to change
//
//   - value.go: Value and its redacting methods.
//     value.go is a twin of orpheum-connect's (look-alike-watch-list.md, Twins): a change to it
//     is copied there in the same batch, and checked to work there.
//   - key.go: the key and secret.key's format (the file lives in the instance's persistent directory, D198, D242).
//   - store.go: the registry of secrets, seal and open, and the "needs re-entering" state after a
//     restore without the key.
//   - bound.go: values sealed for a row of another table, which that table keeps.
//   - backupkeys.go: the keys' file beside the backup copies, its format and its password (D861 §4),
//     and the keys sealed inside a backup for its database.
//   - mark.go: a backup's mark.
//   - restorekeys.go: the keys a restore's order carries, sealed by secret.key.
//   - rotate.go: loading secret.key and rotating it (orpheum secrets rotate), and settling a
//     rotation stopped part way.
package secrets
