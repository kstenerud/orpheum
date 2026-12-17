// SPDX-License-Identifier: AGPL-3.0-or-later

package execx

import (
	"fmt"
	"runtime"
	"sync"
	"syscall"

	"golang.org/x/sys/unix"

	"github.com/kstenerud/orpheum/pkg/guard"
)

// toolProcessAttributes start a tool in its own process group, which a stop kills whole, and have
// the kernel kill it when the node dies, so no FFmpeg outlives the node however the node ends.
// The kernel sends the signal when the thread that started the tool ends, so the node never ends a
// thread of its own (classThread): that is then when the node does.
func toolProcessAttributes() *syscall.SysProcAttr {
	return &syscall.SysProcAttr{Setpgid: true, Pdeathsig: syscall.SIGKILL}
}

// classThread is a runner's one thread in a scheduling class below the node's own, on which it
// starts every run's tool of that class: the idle class, or below playback (isBelowPlay, D741 §1).
// The tool inherits the class, and so does every thread and process it starts after, which Go's
// SysProcAttr cannot set for a child. A thread keeps that class, which an unprivileged process
// cannot leave again, so it is never given back to Go; and it never ends, because the kernel's
// parent-death signal kills every tool a thread started as that thread ends, and Go may have started
// any other run's tool on it before it was taken. A thread for each idle run, ended as its tool
// exited, killed other runs' FFmpeg that way (CI, 2026-12-03).
type classThread struct {
	// isBelowPlay puts the thread in the normal class at belowPlayNice; else it is in the idle class.
	isBelowPlay bool
	once        sync.Once
	starts      chan func()
	enterErr    error
}

// start starts a tool by start on the thread, making the thread at the first call.
func (thread *classThread) start(start func() error) error {
	thread.once.Do(thread.enter)
	if thread.enterErr != nil {
		return fmt.Errorf("enter the scheduling class: %w", thread.enterErr)
	}
	started := make(chan error, 1)
	// A start that panics answers its run with the panic, and the thread goes on for the next.
	thread.starts <- func() { started <- guard.Call(start) }
	return <-started
}

// enter makes the thread: a goroutine locked to its thread for the life of the process, the thread
// put in its class. Where the class is refused the thread is as it was, and goes back to Go.
func (thread *classThread) enter() {
	thread.starts = make(chan func())
	attributes := &unix.SchedAttr{Policy: unix.SCHED_IDLE}
	if thread.isBelowPlay {
		attributes = &unix.SchedAttr{Policy: unix.SCHED_NORMAL, Nice: belowPlayNice}
	}
	entered := make(chan error, 1)
	guard.GoCall(func() error {
		runtime.LockOSThread()
		// Thread 0 is the calling thread, this one alone.
		if err := unix.SchedSetAttr(0, attributes, 0); err != nil {
			runtime.UnlockOSThread()
			entered <- err
			return fmt.Errorf("enter the scheduling class: %w", err)
		}
		entered <- nil
		for start := range thread.starts { // never closed: the thread lives as long as the node
			start()
		}
		return nil
	}, func(error) {})
	thread.enterErr = <-entered
}
