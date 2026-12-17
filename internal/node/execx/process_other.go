// SPDX-License-Identifier: AGPL-3.0-or-later

//go:build !linux

package execx

import "syscall"

// toolProcessAttributes start a tool in its own process group, which a stop kills whole. Only
// Linux can have the kernel kill it when the node dies.
func toolProcessAttributes() *syscall.SysProcAttr {
	return &syscall.SysProcAttr{Setpgid: true}
}

// classThread starts an idle or below-playback run's tool as any other's: only Linux has the
// scheduling classes.
type classThread struct {
	isBelowPlay bool
}

// start starts a tool by start.
func (*classThread) start(start func() error) error {
	return start()
}
