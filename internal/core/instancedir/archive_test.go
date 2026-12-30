// SPDX-License-Identifier: AGPL-3.0-or-later

package instancedir

import (
	"archive/tar"
	"compress/gzip"
	"context"
	"crypto/sha256"
	"errors"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
)

// writeFiles writes each file, by name, into directory.
func writeFiles(t *testing.T, directory string, files map[string]string) {
	t.Helper()
	for name, contents := range files {
		if err := os.WriteFile(filepath.Join(directory, name), []byte(contents), 0o600); err != nil {
			t.Fatal(err)
		}
	}
}

// wantUnpackedWhereNoNodeReads wants the database at extracted, with every password's hash, unpacked
// where no node can read it, never the run directory, which every node is given, and removed by a
// start's RemoveChecks (file-picker.md §9.2).
func wantUnpackedWhereNoNodeReads(t *testing.T, source *Directories, extracted string) {
	t.Helper()
	if filepath.Dir(extracted) != source.restoreDirectory {
		t.Errorf("the database was unpacked to %s; want the restore directory", extracted)
	}
	if running, readErr := os.ReadDir(source.runDirectory); readErr != nil || len(running) != 0 {
		t.Errorf("the run directory after the database was unpacked holds %v, %v; want nothing", running, readErr)
	}
	if err := source.RemoveChecks(); err != nil {
		t.Fatal(err)
	}
	if _, statErr := os.Stat(extracted); !errors.Is(statErr, os.ErrNotExist) {
		t.Errorf("an unpacked database after a start's RemoveChecks: %v; want it removed", statErr)
	}
}

// A backup archive holds the persistent directory's files, the database as its snapshot rather
// than the live file and its WAL, and leaves out what it is told to; a restore writes them back,
// keeping a file the archive does not hold (D242 §5).
func TestBackupArchive_HoldsThePersistentFilesAndRestoresThem(t *testing.T) {
	t.Parallel()
	source := prepareTemporaryDirectories(t)
	writeFiles(t, source.persistentDirectory, map[string]string{
		"persistent.db": "live", "persistent.db-wal": "wal", "config.toml": "listen = 1", "secret.key": "key",
	})
	writeFiles(t, source.backupsDirectory, map[string]string{"snapshot.sqlite": "snapshot"})
	if err := source.WriteBackupArchive("backup.tar.gz", "snapshot.sqlite", []string{"secret.key"}, nil); err != nil {
		t.Fatal(err)
	}
	archivePath := filepath.Join(source.backupsDirectory, "backup.tar.gz")
	info, err := os.Stat(archivePath)
	if err != nil || info.Mode().Perm() != fileMode {
		t.Fatalf("the archive: %v, %v; want it written with mode 0600", info, err)
	}
	names, err := ListBackupArchive(t.Context(), archivePath)
	slices.Sort(names)
	if err != nil || !slices.Equal(names, []string{"config.toml", "persistent.db"}) {
		t.Errorf("the archive holds %v, %v; want the config and the database, not the WAL or the key", names, err)
	}
	extracted, err := source.ExtractBackupDatabase(t.Context(), archivePath, "inspection-1")
	if got, readErr := os.ReadFile(extracted); err != nil || readErr != nil || string(got) != "snapshot" {
		t.Errorf("the extracted database is %q, %v, %v; want the snapshot", got, err, readErr)
	}
	wantUnpackedWhereNoNodeReads(t, source, extracted)
	target := prepareTemporaryDirectories(t)
	writeFiles(t, target.persistentDirectory, map[string]string{
		"persistent.db": "old", "persistent.db-wal": "old wal", "secret.key": "this machine's key",
	})
	if err = target.RestorePersistentFromArchive(t.Context(), archivePath, "persistent.db.restoring"); err != nil {
		t.Fatal(err)
	}
	for name, want := range map[string]string{
		"persistent.db": "snapshot", "config.toml": "listen = 1", "secret.key": "this machine's key",
	} {
		if got, readErr := os.ReadFile(filepath.Join(target.persistentDirectory, name)); readErr != nil ||
			string(got) != want {
			t.Errorf("restored %s = %q, %v; want %q", name, got, readErr, want)
		}
	}
	if _, err = os.Stat(filepath.Join(target.persistentDirectory, "persistent.db-wal")); !os.IsNotExist(err) {
		t.Errorf("the old WAL survived the restore: %v", err)
	}
}

// A backup's manifest is the one entry beside persistent/: read back as written, never listed or
// unpacked as a persistent file, and refused when it comes twice or larger than its ceiling; an
// archive without one has none (file-picker.md §10).
func TestBackupManifest_IsReadAloneAndBounded(t *testing.T) {
	t.Parallel()
	source := prepareTemporaryDirectories(t)
	writeFiles(t, source.persistentDirectory, map[string]string{"persistent.db": "live", "config.toml": "a"})
	writeFiles(t, source.backupsDirectory, map[string]string{"snapshot.sqlite": "snapshot"})
	if err := source.WriteBackupArchive("backup.tar.gz", "snapshot.sqlite", nil, []byte(`{"v":1}`)); err != nil {
		t.Fatal(err)
	}
	archivePath := filepath.Join(source.backupsDirectory, "backup.tar.gz")
	if manifest, err := ReadBackupManifest(t.Context(), archivePath); err != nil || string(manifest) != `{"v":1}` {
		t.Errorf("ReadBackupManifest = %q, %v; want what was written", manifest, err)
	}
	names, err := ListBackupArchive(t.Context(), archivePath)
	if err != nil || slices.Contains(names, BackupManifestName) {
		t.Errorf("ListBackupArchive = %v, %v; want the persistent files alone", names, err)
	}
	target := prepareTemporaryDirectories(t)
	if err = target.RestorePersistentFromArchive(t.Context(), archivePath, "persistent.db.restoring"); err != nil {
		t.Fatal(err)
	}
	if _, err = os.Stat(filepath.Join(target.persistentDirectory, BackupManifestName)); !os.IsNotExist(err) {
		t.Errorf("the manifest was unpacked into persistent: %v", err)
	}
	sum, err := source.BackupFileSHA256(t.Context(), "snapshot.sqlite")
	if err != nil || sum != sha256.Sum256([]byte("snapshot")) {
		t.Errorf("BackupFileSHA256 = %x, %v", sum, err)
	}
	directory := t.TempDir()
	without := filepath.Join(directory, "without.tar.gz")
	writeArchiveOf(t, without, archiveEntry{"persistent.db", "database"})
	if manifest, readErr := ReadBackupManifest(t.Context(), without); readErr != nil || manifest != nil {
		t.Errorf("an archive without a manifest: %q, %v; want none", manifest, readErr)
	}
	for name, sizes := range map[string][]int{
		"twice": {10, 10}, "past its ceiling": {backupManifestCeiling + 1},
	} {
		archivePath = filepath.Join(directory, strings.ReplaceAll(name, " ", "-")+".tar.gz")
		writeManifestsTar(t, archivePath, sizes)
		if _, err = ReadBackupManifest(t.Context(), archivePath); !errors.Is(err, ErrNotABackupArchive) {
			t.Errorf("a manifest %s: %v; want ErrNotABackupArchive", name, err)
		}
	}
}

// writeManifestsTar writes a gzipped tar of a manifest of each size, then a database.
func writeManifestsTar(t *testing.T, path string, sizes []int) {
	t.Helper()
	file, err := os.Create(path)
	if err != nil {
		t.Fatal(err)
	}
	zipped := gzip.NewWriter(file)
	archive := tar.NewWriter(zipped)
	write := func(name string, contents []byte) {
		header := &tar.Header{Typeflag: tar.TypeReg, Name: name, Mode: 0o600, Size: int64(len(contents))}
		if err = archive.WriteHeader(header); err != nil {
			t.Fatal(err)
		}
		if _, err = archive.Write(contents); err != nil {
			t.Fatal(err)
		}
	}
	for _, size := range sizes {
		write(BackupManifestName, make([]byte, size))
	}
	write(archiveFolder+"persistent.db", []byte("database"))
	if err = errors.Join(archive.Close(), zipped.Close(), file.Close()); err != nil {
		t.Fatal(err)
	}
}

// writeTar writes a gzipped tar holding one entry.
func writeTar(t *testing.T, path string, header *tar.Header, contents string) {
	t.Helper()
	file, err := os.Create(path)
	if err != nil {
		t.Fatal(err)
	}
	zipped := gzip.NewWriter(file)
	archive := tar.NewWriter(zipped)
	header.Size = int64(len(contents))
	if header.Typeflag != tar.TypeReg {
		header.Size = 0
		contents = ""
	}
	if err = archive.WriteHeader(header); err != nil {
		t.Fatal(err)
	}
	if _, err = archive.Write([]byte(contents)); err != nil {
		t.Fatal(err)
	}
	if err = errors.Join(archive.Close(), zipped.Close(), file.Close()); err != nil {
		t.Fatal(err)
	}
}

// archiveEntry is a plain file a test archive holds under persistent/.
type archiveEntry struct{ name, contents string }

// writeArchiveOf writes a gzipped tar of entries, in order, each a plain file under persistent/.
func writeArchiveOf(t *testing.T, path string, entries ...archiveEntry) {
	t.Helper()
	file, err := os.Create(path)
	if err != nil {
		t.Fatal(err)
	}
	zipped := gzip.NewWriter(file)
	archive := tar.NewWriter(zipped)
	for _, entry := range entries {
		header := &tar.Header{
			Typeflag: tar.TypeReg, Name: archiveFolder + entry.name, Mode: 0o600, Size: int64(len(entry.contents)),
		}
		if err = archive.WriteHeader(header); err != nil {
			t.Fatal(err)
		}
		if _, err = archive.Write([]byte(entry.contents)); err != nil {
			t.Fatal(err)
		}
	}
	if err = errors.Join(archive.Close(), zipped.Close(), file.Close()); err != nil {
		t.Fatal(err)
	}
}

// A name given twice is refused, as the last would win and a check of the first could install the
// second; so is each name no backup the server writes holds and a restore must never install
// (file-picker.md §10).
func TestListBackupArchive_RefusesANameTwiceAndNamesNoBackupHolds(t *testing.T) {
	t.Parallel()
	directory := t.TempDir()
	database := archiveEntry{"persistent.db", "database"}
	cases := map[string][]archiveEntry{
		"a second persistent.db": {database, {"persistent.db", "another database"}},
		"a second config.toml":   {database, {"config.toml", "a"}, {"config.toml", "b"}},
	}
	for _, refused := range []string{
		"installation-id", "persistent.db-wal", "persistent.db-shm", "persistent.db-journal", "persistent.db.restoring",
	} {
		cases[refused] = []archiveEntry{database, {refused, "x"}}
	}
	for name, entries := range cases {
		path := filepath.Join(directory, name+".tar.gz")
		writeArchiveOf(t, path, entries...)
		if _, err := ListBackupArchive(t.Context(), path); !errors.Is(err, ErrNotABackupArchive) {
			t.Errorf("%s: %v, want ErrNotABackupArchive", name, err)
		}
	}
}

// Unpacking is bounded by the room free on the disk it writes to: an archive whose files together
// unpack past it is refused, as ErrNoRoom, and its database is not swapped in; one that fits is
// restored (file-picker.md §10).
func TestRestorePersistentFromArchive_RefusesAnArchiveUnpackingPastTheRoom(t *testing.T) {
	t.Parallel()
	archivePath := filepath.Join(t.TempDir(), "backup.tar.gz")
	writeArchiveOf(t, archivePath, archiveEntry{"persistent.db", "123456"}, archiveEntry{"config.toml", "123456"})
	for room, wantErr := range map[int64]error{11: ErrNoRoom, 5: ErrNoRoom, 12: nil} {
		target := prepareTemporaryDirectories(t)
		writeFiles(t, target.persistentDirectory, map[string]string{"persistent.db": "old"})
		target.freeRoom = func(string) (int64, error) { return room, nil }
		err := target.RestorePersistentFromArchive(t.Context(), archivePath, "persistent.db.restoring")
		if !errors.Is(err, wantErr) || (wantErr == nil && err != nil) {
			t.Errorf("with %d bytes of room: %v, want %v", room, err, wantErr)
		}
		want := "123456"
		if wantErr != nil {
			want = "old"
		}
		if got, readErr := os.ReadFile(filepath.Join(target.persistentDirectory, "persistent.db")); readErr != nil ||
			string(got) != want {
			t.Errorf("with %d bytes of room the database is %q, %v; want %q", room, got, readErr, want)
		}
	}
}

// Cancelling the context ends the reading of an archive, with the context's error, not a verdict on
// the archive (file-picker.md §9.2).
func TestListBackupArchive_EndsWhenItsContextIsCancelled(t *testing.T) {
	t.Parallel()
	archivePath := filepath.Join(t.TempDir(), "backup.tar.gz")
	writeArchiveOf(t, archivePath, archiveEntry{"persistent.db", "database"})
	ctx, cancel := context.WithCancel(t.Context())
	cancel()
	if _, err := ListBackupArchive(ctx, archivePath); !errors.Is(err, context.Canceled) ||
		errors.Is(err, ErrNotABackupArchive) {
		t.Errorf("a cancelled list: %v, want context.Canceled alone", err)
	}
	target := prepareTemporaryDirectories(t)
	if _, err := target.ExtractBackupDatabase(ctx, archivePath, "inspection-1"); !errors.Is(err, context.Canceled) {
		t.Errorf("a cancelled extraction: %v, want context.Canceled", err)
	}
}

// ReadFileBeside reads at most 1 MiB, refusing a larger file as ErrFileTooLarge: a keys' file is
// a few keys, and the file outside the instance may be anyone's (file-picker.md §9.2).
func TestReadFileBeside_RefusesAFileLargerThanAMebibyte(t *testing.T) {
	t.Parallel()
	directory := t.TempDir()
	writeFiles(t, directory, map[string]string{
		"largest": strings.Repeat("k", fileBesideCeiling), "larger": strings.Repeat("k", fileBesideCeiling+1),
	})
	if contents, err := ReadFileBeside(filepath.Join(directory, "largest")); err != nil ||
		len(contents) != fileBesideCeiling {
		t.Errorf("a file of 1 MiB: %d bytes, %v; want it read", len(contents), err)
	}
	if _, err := ReadFileBeside(filepath.Join(directory, "larger")); !errors.Is(err, ErrFileTooLarge) {
		t.Errorf("a file past 1 MiB: %v, want ErrFileTooLarge", err)
	}
	if _, err := ReadFileBeside(filepath.Join(directory, "missing")); !errors.Is(err, ErrNotFound) {
		t.Errorf("a file not there: %v, want ErrNotFound", err)
	}
}

// An archive is restored only when it holds plain files under persistent/ and a database: a name
// that climbs out, a folder, a link or a stray file is refused before anything is written.
func TestListBackupArchive_RefusesAnythingButPlainFilesUnderPersistent(t *testing.T) {
	t.Parallel()
	directory := t.TempDir()
	for name, header := range map[string]*tar.Header{
		"climbing":    {Typeflag: tar.TypeReg, Name: "persistent/../secret.key", Mode: 0o600},
		"nested":      {Typeflag: tar.TypeReg, Name: "persistent/sub/persistent.db", Mode: 0o600},
		"outside":     {Typeflag: tar.TypeReg, Name: "persistent.db", Mode: 0o600},
		"link":        {Typeflag: tar.TypeSymlink, Name: "persistent/persistent.db", Linkname: "/etc/passwd"},
		"hidden":      {Typeflag: tar.TypeReg, Name: "persistent/.persistent.db", Mode: 0o600},
		"no database": {Typeflag: tar.TypeReg, Name: "persistent/config.toml", Mode: 0o600},
	} {
		path := filepath.Join(directory, name+".tar.gz")
		writeTar(t, path, header, "x")
		if _, err := ListBackupArchive(t.Context(), path); !errors.Is(err, ErrNotABackupArchive) {
			t.Errorf("%s: %v, want ErrNotABackupArchive", name, err)
		}
	}
	notAnArchive := filepath.Join(directory, "plain")
	writeFiles(t, directory, map[string]string{"plain": "not gzip"})
	if _, err := ListBackupArchive(t.Context(), notAnArchive); !errors.Is(err, ErrNotABackupArchive) {
		t.Errorf("a file that is no archive: %v, want ErrNotABackupArchive", err)
	}
}
