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
// thread of its own (idleThread): that is then when the node does.
func toolProcessAttributes() *syscall.SysProcAttr {
	return &syscall.SysProcAttr{Setpgid: true, Pdeathsig: syscall.SIGKILL}
}

// idleThread is a runner's one thread in the idle scheduling class, on which it starts every idle
// run's tool: the tool inherits the class, and so does every thread and process it starts after,
// which Go's SysProcAttr cannot set for a child. A thread keeps that class, which an unprivileged
// process cannot leave again, so it is never given back to Go; and it never ends, because the
// kernel's parent-death signal kills every tool a thread started as that thread ends, and Go may
// have started any other run's tool on it before it was taken. A thread for each idle run, ended
// as its tool exited, killed other runs' FFmpeg that way (CI, 2026-12-03).
type idleThread struct {
	once     sync.Once
	starts   chan func()
	enterErr error
}

// start starts a tool by start on the idle thread, making the thread at the first call.
func (thread *idleThread) start(start func() error) error {
	thread.once.Do(thread.enter)
	if thread.enterErr != nil {
		return fmt.Errorf("enter the idle scheduling class: %w", thread.enterErr)
	}
	started := make(chan error, 1)
	// A start that panics answers its run with the panic, and the thread goes on for the next.
	thread.starts <- func() { started <- guard.Call(start) }
	return <-started
}

// enter makes the thread: a goroutine locked to its thread for the life of the process, the thread
// put in the idle class. Where the class is refused the thread is as it was, and goes back to Go.
func (thread *idleThread) enter() {
	thread.starts = make(chan func())
	entered := make(chan error, 1)
	guard.GoCall(func() error {
		runtime.LockOSThread()
		// Thread 0 is the calling thread, this one alone.
		if err := unix.SchedSetAttr(0, &unix.SchedAttr{Policy: unix.SCHED_IDLE}, 0); err != nil {
			runtime.UnlockOSThread()
			entered <- err
			return fmt.Errorf("enter the idle scheduling class: %w", err)
		}
		entered <- nil
		for start := range thread.starts { // never closed: the thread lives as long as the node
			start()
		}
		return nil
	}, func(error) {})
	thread.enterErr = <-entered
}
