// SPDX-License-Identifier: AGPL-3.0-or-later

package slogx

import (
	"bufio"
	"bytes"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"slices"
	"sync"
	"sync/atomic"
	"time"
)

// RecentFileMostBytes is how large one of a process's recent log files grows before the next line
// goes to the other: two files, so at most about twice this on disk, whatever runs for how long.
const RecentFileMostBytes = 10 << 20

// The recent log's two files, in its folder. Each holds a run of lines; the one whose first line is
// the newer is the one being written, the other the run before it. A full file is not renamed but
// the other one written anew, so the two names stay what they are and nothing is removed.
const (
	RecentFileFirst  = "recent.1.log"
	RecentFileSecond = "recent.2.log"
)

// The recent log's folder and files are the process's alone.
const (
	recentFolderMode = 0o700
	recentFileMode   = 0o600
)

// RecentFiles are a process's recent log written to disk, in JSON whatever the log's format, at
// every level the recent log keeps, so the lines from before a restart or a crash are there to be
// read after it (D524 §3 keeps them only in memory). A failed write costs only the file: the
// logger says it on its destination, as a lasting failure (Failing), and the next line tries again.
// Safe for concurrent use.
type RecentFiles struct {
	folder    string
	mostBytes int64
	failing   Failing
	// beganNanos is the time of the first line this process gave, in Unix nanoseconds, zero until
	// then: a line before it in the files is from a process before this one.
	beganNanos atomic.Int64

	mutex sync.Mutex
	// file is the one being written and current its name, nil until the first line, and after a
	// failed write until the next; size is how much it holds.
	file    *os.File
	current string
	size    int64
	closed  bool
}

// NewRecentFiles are recent log files in folder, each up to mostBytes. Nothing is opened until the
// first line is written.
func NewRecentFiles(folder string, mostBytes int64) *RecentFiles {
	return &RecentFiles{folder: folder, mostBytes: mostBytes}
}

// Write appends one line the JSON handler wrote, going to the other file, written anew, first when
// it would grow the one being written past mostBytes. It is the handler's one write of a line.
func (files *RecentFiles) Write(line []byte) (int, error) {
	files.mutex.Lock()
	defer files.mutex.Unlock()
	if files.closed {
		return len(line), nil
	}
	if files.file == nil {
		if err := files.open(); err != nil {
			return 0, err
		}
	}
	if files.size > 0 && files.size+int64(len(line)) > files.mostBytes {
		if err := files.switchFile(); err != nil {
			return 0, err
		}
	}
	written, err := files.file.Write(line)
	files.size += int64(written)
	if err != nil {
		// Closed, so the next line opens it again: the folder may be back, or the disk have room.
		_ = files.file.Close() //nolint:errcheck // the write's error is the one said
		files.file = nil
		return written, fmt.Errorf("write the recent log file: %w", err)
	}
	return written, nil
}

// open makes the folder and opens the file being written, the one whose first line is the newer,
// for appending: the lines already in it are the ones a report wants after a crash.
func (files *RecentFiles) open() error {
	if err := os.MkdirAll(files.folder, recentFolderMode); err != nil {
		return fmt.Errorf("make the recent log's folder: %w", err)
	}
	if files.current == "" {
		files.current = RecentFileFirst
		if firstLineTime(files.path(RecentFileSecond)).After(firstLineTime(files.path(RecentFileFirst))) {
			files.current = RecentFileSecond
		}
	}
	file, err := os.OpenFile(files.path(files.current), os.O_WRONLY|os.O_CREATE|os.O_APPEND, recentFileMode)
	if err != nil {
		return fmt.Errorf("open the recent log file: %w", err)
	}
	info, err := file.Stat()
	if err != nil {
		return errors.Join(fmt.Errorf("read the recent log file's size: %w", err), file.Close())
	}
	files.file, files.size = file, info.Size()
	return nil
}

// switchFile closes the full file and writes the other anew, as os.Create does.
func (files *RecentFiles) switchFile() error {
	closeErr := files.file.Close()
	files.file = nil
	files.current = files.other(files.current)
	file, err := os.OpenFile(files.path(files.current), os.O_WRONLY|os.O_CREATE|os.O_TRUNC|os.O_APPEND,
		recentFileMode)
	if err != nil {
		return errors.Join(fmt.Errorf("open the recent log file anew: %w", err), closeErr)
	}
	files.file, files.size = file, 0
	if closeErr != nil {
		return fmt.Errorf("close the full recent log file: %w", closeErr)
	}
	return nil
}

// other is the file that is not name.
func (files *RecentFiles) other(name string) string {
	if name == RecentFileFirst {
		return RecentFileSecond
	}
	return RecentFileFirst
}

// path is the file name's path in the folder.
func (files *RecentFiles) path(name string) string {
	return filepath.Join(files.folder, name)
}

// Close closes the file being written; a line after it is not written.
func (files *RecentFiles) Close() error {
	files.mutex.Lock()
	defer files.mutex.Unlock()
	files.closed = true
	if files.file == nil {
		return nil
	}
	err := files.file.Close()
	files.file = nil
	if err != nil {
		return fmt.Errorf("close the recent log file: %w", err)
	}
	return nil
}

// begin notes the time of a line this process gave, the first one's alone kept.
func (files *RecentFiles) begin(at time.Time) {
	files.beganNanos.CompareAndSwap(0, at.UnixNano())
}

// Earlier are the last most lines in the files from before this process's first line, the oldest
// first, and how many lines did not read as a line; none before this process logged.
func (files *RecentFiles) Earlier(most int) (lines []Line, unread int, err error) {
	var began time.Time
	if nanos := files.beganNanos.Load(); nanos != 0 {
		began = time.Unix(0, nanos)
	}
	for _, path := range RecentFilePaths(files.folder) {
		read, unreadHere, readErr := readRecentFile(path, func(line Line) bool {
			return began.IsZero() || line.Time.Before(began)
		})
		lines, unread, err = append(lines, read...), unread+unreadHere, errors.Join(err, readErr)
	}
	slices.SortStableFunc(lines, func(a, b Line) int { return a.Time.Compare(b.Time) })
	return lines[max(0, len(lines)-most):], unread, err
}

// RecentFilePaths are the recent log files that are in folder, the older run first.
func RecentFilePaths(folder string) []string {
	var paths []string
	for _, name := range []string{RecentFileFirst, RecentFileSecond} {
		path := filepath.Join(folder, name)
		if _, err := os.Stat(path); err == nil {
			paths = append(paths, path)
		}
	}
	if len(paths) == 2 && firstLineTime(paths[0]).After(firstLineTime(paths[1])) {
		paths[0], paths[1] = paths[1], paths[0]
	}
	return paths
}

// KeepRecentFiles keeps in recent the lines of the recent log files in folder, the older first, as
// KeepWritten keeps a written log's: the newest line's time and the lines that did not read.
func (recent *Recent) KeepRecentFiles(folder string) (newest time.Time, unread int, err error) {
	for _, path := range RecentFilePaths(folder) {
		file, openErr := os.Open(path) //nolint:gosec // the process's own recent log, in its instance
		if openErr != nil {
			err = errors.Join(err, fmt.Errorf("open the recent log file: %w", openErr))
			continue
		}
		newestHere, unreadHere, readErr := recent.KeepWritten(file, FormatJSON)
		err = errors.Join(err, readErr, file.Close())
		unread += unreadHere
		if newestHere.After(newest) {
			newest = newestHere
		}
	}
	return newest, unread, err
}

// readRecentFile is the lines of the recent log file at path that isWanted, in its order.
func readRecentFile(path string, isWanted func(Line) bool) (lines []Line, unread int, err error) {
	file, err := os.Open(path) //nolint:gosec // the process's own recent log, in its instance
	if err != nil {
		return nil, 0, fmt.Errorf("open the recent log file: %w", err)
	}
	defer func() { _ = file.Close() }() //nolint:errcheck // read only
	scanner := bufio.NewScanner(file)
	scanner.Buffer(make([]byte, 0, 64<<10), writtenLineMostBytes)
	for scanner.Scan() {
		if len(bytes.TrimSpace(scanner.Bytes())) == 0 {
			continue
		}
		line, ok := readJSONLine(scanner.Bytes())
		switch {
		case !ok:
			unread++
		case isWanted(line):
			lines = append(lines, line)
		}
	}
	if err = scanner.Err(); err != nil {
		return lines, unread, fmt.Errorf("read the recent log file: %w", err)
	}
	return lines, unread, nil
}

// firstLineTime is the time of the first line of the recent log file at path, zero for a file that
// is not there, is empty or does not begin with a line.
func firstLineTime(path string) time.Time {
	file, err := os.Open(path) //nolint:gosec // the process's own recent log, in its instance
	if err != nil {
		return time.Time{}
	}
	defer func() { _ = file.Close() }() //nolint:errcheck // read only
	first, err := bufio.NewReaderSize(file, 64<<10).ReadBytes('\n')
	if err != nil && !errors.Is(err, io.EOF) {
		return time.Time{}
	}
	line, ok := readJSONLine(first)
	if !ok {
		return time.Time{}
	}
	return line.Time
}
