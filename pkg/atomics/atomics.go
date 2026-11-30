// SPDX-License-Identifier: AGPL-3.0-or-later

package atomics

import (
	"crypto/rand"
	"errors"
	"fmt"
	"io"
	"os"
)

// WriteFile writes contents to name under root, whole and durably, with mode.
func WriteFile(root *os.Root, name string, contents []byte, mode os.FileMode) error {
	return WriteStream(root, name, mode, func(output io.Writer) error {
		if _, err := output.Write(contents); err != nil {
			return fmt.Errorf("write %s: %w", name, err)
		}
		return nil
	})
}

// WriteStream writes name under root as write produces it, through a temporary file beside it,
// synced, then renamed over the name, and the directory synced: a crash leaves the old file or the
// whole new one.
func WriteStream(root *os.Root, name string, mode os.FileMode, write func(io.Writer) error) error {
	return writeThrough(root, name, mode, write, true)
}

// Replace writes contents to name under root whole, but not durably: no reader sees part of it, but
// a crash may lose it. For what can be made again.
func Replace(root *os.Root, name string, contents []byte, mode os.FileMode) error {
	return writeThrough(root, name, mode, func(output io.Writer) error {
		if _, err := output.Write(contents); err != nil {
			return fmt.Errorf("write %s: %w", name, err)
		}
		return nil
	}, false)
}

// temporaryName is the temporary file a write of name goes through: hidden, beside it, and its own.
func temporaryName(name string) string {
	return "." + name + "." + rand.Text()
}

// temporaryEndLength is the length of a temporary file's random end: rand.Text's, 26 letters of
// base32, which TestTemporaryTarget_NamesTheFileAWritesTemporaryWasFor holds it to.
const temporaryEndLength = 26

// TemporaryTarget says which name file, as its name says, is the temporary of a write of: one a crash
// between its making and its rename leaves behind, for whoever owns the directory to remove; and
// whether it is one at all.
func TemporaryTarget(file string) (name string, isTemporary bool) {
	end := len(file) - temporaryEndLength - 1
	if end < 2 || file[0] != '.' || file[end] != '.' {
		return "", false
	}
	for _, letter := range file[end+1:] {
		if (letter < 'A' || letter > 'Z') && (letter < '2' || letter > '7') {
			return "", false
		}
	}
	return file[1:end], true
}

func writeThrough(
	root *os.Root, name string, mode os.FileMode, write func(io.Writer) error, isDurable bool,
) (err error) {
	temporary := temporaryName(name)
	handle, err := root.OpenFile(temporary, os.O_WRONLY|os.O_CREATE|os.O_EXCL, mode)
	if err != nil {
		return fmt.Errorf("create a temporary file for %s: %w", name, err)
	}
	defer func() {
		if err != nil {
			err = errors.Join(err, ignoreMissing(root.Remove(temporary)))
		}
	}()
	if err = write(handle); err != nil {
		return errors.Join(err, handle.Close())
	}
	if isDurable {
		if err = handle.Sync(); err != nil {
			return errors.Join(fmt.Errorf("sync %s: %w", temporary, err), handle.Close())
		}
	}
	if err = handle.Close(); err != nil {
		return fmt.Errorf("close %s: %w", temporary, err)
	}
	if err = root.Rename(temporary, name); err != nil {
		return fmt.Errorf("move %s into place: %w", name, err)
	}
	if !isDurable {
		return nil
	}
	return SyncDirectory(root)
}

// SyncDirectory makes a rename in root's directory durable.
func SyncDirectory(root *os.Root) error {
	handle, err := root.Open(".")
	if err != nil {
		return fmt.Errorf("open %s to sync it: %w", root.Name(), err)
	}
	syncErr, closeErr := handle.Sync(), handle.Close()
	if syncErr != nil {
		syncErr = fmt.Errorf("sync %s: %w", root.Name(), syncErr)
	}
	if closeErr != nil {
		closeErr = fmt.Errorf("close %s: %w", root.Name(), closeErr)
	}
	return errors.Join(syncErr, closeErr)
}

func ignoreMissing(err error) error {
	if errors.Is(err, os.ErrNotExist) {
		return nil
	}
	return err
}
