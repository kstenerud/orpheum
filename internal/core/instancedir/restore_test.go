// SPDX-License-Identifier: AGPL-3.0-or-later

package instancedir

import (
	"errors"
	"os"
	"path/filepath"
	"testing"
)

// stagedRestore is an instance whose persistent directory holds config.toml "old" and whose
// restore has made persistent.new with config.toml "new".
func stagedRestore(t *testing.T) *Directories {
	t.Helper()
	directories := prepareTemporaryDirectories(t)
	writeFiles(t, directories.persistentDirectory, map[string]string{fullConfigName: "old"})
	staged, err := directories.StageRestore()
	if err != nil {
		t.Fatal(err)
	}
	writeFiles(t, staged.persistentDirectory, map[string]string{fullConfigName: "new"})
	return directories
}

// configAt is the config.toml under directory, or "" when there is none.
func configAt(t *testing.T, directory string) string {
	t.Helper()
	contents, err := os.ReadFile(filepath.Join(directory, fullConfigName))
	if errors.Is(err, os.ErrNotExist) {
		return ""
	}
	if err != nil {
		t.Fatal(err)
	}
	return string(contents)
}

// restorePath is name in the restore directory.
func (directories *Directories) restorePath(name string) string {
	return filepath.Join(directories.restoreDirectory, name)
}

// The made directory is swapped in and the old one kept as persistent.old; swapping again changes
// nothing, as a start after a stop does (file-picker.md §9.3).
func TestSwapInRestore_SwapsTheMadeDirectoryInAndKeepsTheOld(t *testing.T) {
	t.Parallel()
	directories := stagedRestore(t)
	for range 2 {
		if outcome, err := directories.SwapInRestore(); outcome != Swapped || err != nil {
			t.Fatalf("swap: %v, %v; want Swapped", outcome, err)
		}
		got, old := configAt(t, directories.persistentDirectory), configAt(t, directories.restorePath(oldName))
		if got != "new" || old != "old" {
			t.Fatalf("persistent holds %q and persistent.old %q; want new and old", got, old)
		}
	}
}

// Judged by persistent.new and then persistent.old (D881 §1): after the first rename, a persistent
// directory a start wrote meanwhile holds none of the data and is moved aside, never taken for the
// old data.
func TestSwapInRestore_MovesAsideWhatWasWrittenAfterTheFirstRename(t *testing.T) {
	t.Parallel()
	directories := stagedRestore(t)
	if err := os.Rename(directories.persistentDirectory, directories.restorePath(oldName)); err != nil {
		t.Fatal(err)
	}
	if err := os.Mkdir(directories.persistentDirectory, directoryMode); err != nil {
		t.Fatal(err)
	}
	writeFiles(t, directories.persistentDirectory, map[string]string{fullConfigName: "written since"})
	if outcome, err := directories.SwapInRestore(); outcome != Swapped || err != nil {
		t.Fatalf("swap: %v, %v; want Swapped", outcome, err)
	}
	for directory, want := range map[string]string{
		directories.persistentDirectory: "new", directories.restorePath(oldName): "old",
		directories.restorePath(strayName): "written since",
	} {
		if got := configAt(t, directory); got != want {
			t.Errorf("%s holds %q, want %q", directory, got, want)
		}
	}
}

// A persistent directory holding files but no config.toml is not taken for the instance's and is
// left; an empty one is removed and a missing one is as moved, so the made one goes in.
func TestSwapInRestore_JudgesThePersistentDirectoryByItsConfig(t *testing.T) {
	t.Parallel()
	notOurs := stagedRestore(t)
	writeFiles(t, notOurs.persistentDirectory, map[string]string{"other": "x"})
	if err := os.Remove(filepath.Join(notOurs.persistentDirectory, fullConfigName)); err != nil {
		t.Fatal(err)
	}
	if outcome, err := notOurs.SwapInRestore(); outcome != NotSwapped || !errors.Is(err, ErrPersistentNotOurs) {
		t.Errorf("a persistent directory with no config: %v, %v; want NotSwapped, ErrPersistentNotOurs", outcome, err)
	}
	for _, name := range []string{"empty", "missing"} {
		directories := stagedRestore(t)
		if err := os.RemoveAll(directories.persistentDirectory); err != nil {
			t.Fatal(err)
		}
		if name == "empty" {
			if err := os.Mkdir(directories.persistentDirectory, directoryMode); err != nil {
				t.Fatal(err)
			}
		}
		if outcome, err := directories.SwapInRestore(); outcome != Swapped || err != nil ||
			configAt(t, directories.persistentDirectory) != "new" {
			t.Errorf("an %s persistent directory: %v, %v; want the made one swapped in", name, outcome, err)
		}
	}
}

// refusing has the nth rename, counting from 1, refused once or, isAlways, from then on.
func refusing(directories *Directories, nth int, isAlways bool) {
	count := 0
	directories.rename = func(from, to string) error {
		count++
		if count == nth || (isAlways && count > nth) {
			return errors.New("refused")
		}
		return os.Rename(from, to)
	}
}

// With each rename refused, once or always, the data is all old or all new, the outcome is told
// true, and persistent.old is kept unless the restore was restored; a refused rename back halts
// (file-picker.md §9.3).
func TestSwapInRestore_ARefusedRenameLeavesTheOldOrTheNewAndSaysWhich(t *testing.T) {
	t.Parallel()
	for nth := 1; nth <= 3; nth++ {
		for _, isAlways := range []bool{false, true} {
			checkRefusedRename(t, nth, isAlways)
		}
	}
}

// checkRefusedRename swaps a made restore in with the nth rename refused, once or always, and checks
// what TestSwapInRestore_ARefusedRenameLeavesTheOldOrTheNewAndSaysWhich says.
func checkRefusedRename(t *testing.T, nth int, isAlways bool) {
	t.Helper()
	directories := stagedRestore(t)
	refusing(directories, nth, isAlways)
	outcome, swapErr := directories.SwapInRestore()
	want := map[int]SwapOutcome{1: NotSwapped, 2: NotSwapped, 3: Swapped}[nth]
	if nth == 2 && isAlways {
		want = MustHalt
	}
	if outcome != want {
		t.Errorf("rename %d refused (always %v): %v, %v; want %v", nth, isAlways, outcome, swapErr, want)
		return
	}
	if outcome == MustHalt {
		if configAt(t, directories.restorePath(oldName)) != "old" {
			t.Errorf("rename %d refused (always %v): the halt lost persistent.old", nth, isAlways)
		}
		return
	}
	wantData := map[SwapOutcome]string{Swapped: "new", NotSwapped: "old", MustHalt: ""}[outcome]
	if got := configAt(t, directories.persistentDirectory); got != wantData {
		t.Errorf("rename %d refused (always %v): persistent holds %q, want %q", nth, isAlways, got, wantData)
	}
	directories.rename = os.Rename
	if _, err := directories.FinishRestore(outcome == Swapped); err != nil {
		t.Fatal(err)
	}
	if got := configAt(t, directories.persistentDirectory); got != wantData {
		t.Errorf("rename %d refused (always %v): finished, persistent holds %q, want %q", nth, isAlways, got, wantData)
	}
}

// Finishing removes persistent.new and the copy, and persistent.old only when the restore was
// restored. With no config.toml in the persistent directory, an order not restored has persistent.old
// put back, never removed (D881 §1); a restored one keeps the made data, as its order says, and keeps
// persistent.old too, saying so, since it is never removed while persistent holds no config.toml.
// Enforced by the cases below and finishedWithoutConfig.
func TestFinishRestore_RemovesTheOldDataOnlyWhenRestored(t *testing.T) {
	t.Parallel()
	for _, isRestored := range []bool{true, false} {
		directories := stagedRestore(t)
		writeFiles(t, directories.restoreDirectory, map[string]string{restoreCopyName: "copy"})
		if outcome, err := directories.SwapInRestore(); outcome != Swapped || err != nil {
			t.Fatal(outcome, err)
		}
		if _, err := directories.FinishRestore(isRestored); err != nil {
			t.Fatal(err)
		}
		isOldThere, err := directories.HasRestoreOld()
		if err != nil || isOldThere == isRestored {
			t.Errorf("restored %v: persistent.old kept %v, %v; want it kept only when not restored",
				isRestored, isOldThere, err)
		}
		for _, name := range []string{stagedName, restoreCopyName} {
			isThere, existsErr := exists(directories.restorePath(name))
			if existsErr != nil || isThere {
				t.Errorf("restored %v: %s is still there (%v)", isRestored, name, existsErr)
			}
		}
	}
	if got := finishedWithoutConfig(t, false); got != "old" {
		t.Errorf("not restored, no config.toml in place: persistent holds %q after finishing, "+
			"want the old put back", got)
	}
	if got := finishedWithoutConfig(t, true); got != "" {
		t.Errorf("restored, no config.toml in place: persistent holds %q's config after finishing, "+
			"want the made data kept", got)
	}
}

// finishedWithoutConfig swaps a made restore in, removes its config.toml and finishes it, restored or
// not: the config the persistent directory then holds, "" for none.
func finishedWithoutConfig(t *testing.T, isRestored bool) string {
	t.Helper()
	directories := stagedRestore(t)
	if outcome, err := directories.SwapInRestore(); outcome != Swapped || err != nil {
		t.Fatal(outcome, err)
	}
	if err := os.Remove(filepath.Join(directories.persistentDirectory, fullConfigName)); err != nil {
		t.Fatal(err)
	}
	_, finishErr := directories.FinishRestore(isRestored)
	isOldThere, err := directories.HasRestoreOld()
	switch {
	case err != nil:
		t.Fatal(err)
	case isRestored && (finishErr == nil || !isOldThere):
		t.Errorf("restored, no config.toml in place: persistent.old kept %v, said %v; want it kept and said",
			isOldThere, finishErr)
	case !isRestored && finishErr != nil:
		t.Fatal(finishErr)
	}
	if isThere, err := exists(filepath.Join(directories.persistentDirectory, fullConfigName)); err != nil || !isThere {
		return ""
	}
	return configAt(t, directories.persistentDirectory)
}
