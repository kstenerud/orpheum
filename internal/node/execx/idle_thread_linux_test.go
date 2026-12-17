// SPDX-License-Identifier: AGPL-3.0-or-later

package execx

import (
	"fmt"
	"os"
	"testing"

	"golang.org/x/sys/unix"
)

// The kernel's parent-death signal kills every tool a thread started as the thread ends, so the
// thread idle runs start on is one, and still there when their tools have gone: a thread for each,
// ended with its tool, killed whatever other run Go had started on it earlier (CI, 2026-12-03).
func TestIdleThread_StartsEveryToolOnOneThreadThatOutlivesThem(t *testing.T) {
	t.Parallel()
	var thread classThread
	var threads [3]int
	for index := range threads {
		if err := thread.start(func() error {
			threads[index] = unix.Gettid()
			return nil
		}); err != nil {
			t.Fatal(err)
		}
	}
	if threads[0] != threads[1] || threads[1] != threads[2] {
		t.Fatalf("three idle starts ran on threads %v; want one thread", threads)
	}
	// Each start has returned, as a run whose tool exited has: the thread is still the process's.
	if _, err := os.Stat(fmt.Sprintf("/proc/self/task/%d", threads[0])); err != nil {
		t.Fatalf("the idle thread ended once its starts were done: %v", err)
	}
	stat, err := os.ReadFile(fmt.Sprintf("/proc/self/task/%d/stat", threads[0]))
	if err != nil {
		t.Fatal(err)
	}
	if got := policyOfStat(t, stat); got != policyIdle {
		t.Errorf("the idle thread's policy is %s; want %s", got, policyIdle)
	}
}
