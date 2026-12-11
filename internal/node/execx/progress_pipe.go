// SPDX-License-Identifier: AGPL-3.0-or-later

package execx

import (
	"fmt"
	"os"
	"os/exec"
	"time"

	"github.com/kstenerud/orpheum/pkg/guard"
)

// progressPipe is a watched run's -progress pipe: FFmpeg writes into it as descriptor
// progressFD, and the watchdog reads it.
type progressPipe struct {
	reader, writer *os.File
	isRead         chan struct{}
}

// openProgressPipe opens the pipe and hands its writing end to command as descriptor progressFD.
func openProgressPipe(command *exec.Cmd) (*progressPipe, error) {
	reader, writer, err := os.Pipe()
	if err != nil {
		return nil, fmt.Errorf("open the progress pipe: %w", err)
	}
	command.ExtraFiles = []*os.File{writer} // the first extra file is descriptor 3, progressFD
	return &progressPipe{reader: reader, writer: writer, isRead: make(chan struct{})}, nil
}

// abandon closes the pipe of a run that never started; nil does nothing.
func (pipe *progressPipe) abandon() {
	if pipe == nil {
		return
	}
	_ = pipe.writer.Close() //nolint:errcheck // a pipe closes without error
	_ = pipe.reader.Close() //nolint:errcheck // a pipe closes without error
}

// startReading closes the node's copy of the writing end, which the tool now holds, and reads what
// the tool writes into dog until the tool's end closes.
func (pipe *progressPipe) startReading(dog *watchdog) {
	_ = pipe.writer.Close() //nolint:errcheck // a pipe closes without error
	// A reading that panics ends, its end told: the watchdog then hears no more movement and stops
	// the run as stalled.
	guard.GoCall(func() error {
		defer close(pipe.isRead)
		dog.readProgress(pipe.reader)
		return nil
	}, func(error) {})
}

// finishReading waits for the last of the progress once the run has exited, and no longer than
// waitDelay for a process that outlived it with the pipe open; nil does nothing.
func (pipe *progressPipe) finishReading() {
	if pipe == nil {
		return
	}
	timer := time.NewTimer(waitDelay)
	defer timer.Stop()
	select {
	case <-pipe.isRead:
	case <-timer.C:
	}
	_ = pipe.reader.Close() //nolint:errcheck // a pipe closes without error
	<-pipe.isRead
}
