// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"testing"

	"github.com/kstenerud/orpheum/internal/deployment"
)

// A server a compose file runs, by a household route or the install script's, is started again by its
// restart policy once a restore is asked, so it stops; any other halts, waiting for a person to start
// it, and a second halt asked is harmless (file-picker.md §9.3).
func TestExitForRestore_StopsWhereSomethingStartsItAgainAndHaltsElsewhere(t *testing.T) {
	t.Parallel()
	for _, route := range []deployment.InstallRoute{
		deployment.ByDocker, deployment.ByMac, deployment.ByWindows,
		deployment.ByInstallScript,
	} {
		if restartsBySelf, _ := exitForRestore(string(route), make(chan struct{})); !restartsBySelf {
			t.Errorf("a server installed by %q halts for a restore; want it stopped, to be started again", route)
		}
	}
	for _, route := range []string{"", "dev"} {
		halted := make(chan struct{})
		restartsBySelf, exit := exitForRestore(route, halted)
		if restartsBySelf {
			t.Errorf("a server installed by %q is said to start again by itself", route)
		}
		exit()
		exit()
		select {
		case <-halted:
		default:
			t.Errorf("a server installed by %q was not halted for a restore", route)
		}
	}
}
