// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"errors"
	"strconv"
	"strings"

	"github.com/kstenerud/orpheum/internal/core/auth"
	"github.com/kstenerud/orpheum/internal/core/home"
	"github.com/kstenerud/orpheum/internal/core/instancedir"
)

// runSetupCodes keeps the setup code in the instance's restore directory, mode 0600, which no node is
// given (instancedir.SetupCodeFileName, file-picker.md §9.4), and, when
// shown names a file, shows it there too while no admin exists, for a person who looks in the data
// folder rather than the log (D449 §3). Its reach makes the links that carry the code (D527 §1.2),
// and command is the setup-code command that prints them again (Instance.setupCodeCommand).
type runSetupCodes struct {
	directories *instancedir.Directories
	shown       setupCodeShown
	reach       setupReach
	command     string
}

// setupCodesOf are the setup codes of a core running with config: the port a browser at home opens it
// on is the compose file's published one when start names it, else the plain listener's.
func setupCodesOf(directories *instancedir.Directories, config Config, outside wiring) runSetupCodes {
	port := outside.setupCodeShown.httpPort
	if port == 0 {
		port = portOf(config.Server.Listen)
	}
	interfaces := outside.interfaces
	if interfaces == nil {
		interfaces = systemInterfaces
	}
	return runSetupCodes{
		directories: directories, shown: outside.setupCodeShown,
		reach:   setupReach{port: port, interfaces: interfaces, known: seededAddressAtHome(config)},
		command: config.Instance.setupCodeCommand(),
	}
}

// knowing is codes with their links made at the address at home keeper knows, when it knows one
// (D588 §3), rather than at the seed alone.
func (codes runSetupCodes) knowing(keeper *home.AddressAtHome) runSetupCodes {
	codes.reach.known = knownAddressAtHome(keeper)
	return codes
}

func (codes runSetupCodes) Read() (string, error) {
	contents, err := codes.directories.ReadSetupCode()
	if errors.Is(err, instancedir.ErrNotFound) {
		return "", auth.ErrNoSetupCode
	}
	return string(contents), err
}

func (codes runSetupCodes) Write(code string) error {
	return codes.directories.WriteSetupCode([]byte(code))
}

// Remove removes the code, and the file showing it, once the first admin is made.
func (codes runSetupCodes) Remove() error {
	if err := codes.directories.RemoveSetupCode(); err != nil {
		return err
	}
	if codes.shown.file == "" {
		return nil
	}
	return instancedir.RemoveFileBeside(codes.shown.file)
}

// show writes code to the shown file, readable by the server's user alone, as its kept copy
// is: the code first, then the links that open the setup page with it filled in (D527 §1.2) and where
// else it is entered; with no file it writes nothing.
func (codes runSetupCodes) show(code string) error {
	if codes.shown.file == "" {
		return nil
	}
	text := code + "\n\nOrpheum's one-time setup code. "
	if links := codes.reach.links(code); len(links) > 0 {
		text += "Open one of these links in a browser at home to make the first admin; it fills the code " +
			"in:\n\n" + strings.Join(links, "\n") + "\n\nOr open Orpheum at its address alone, " +
			codes.addressInWords() + ", and enter the code on the first page."
	} else {
		text += "Open Orpheum in a browser at home, at " + codes.addressInWords() +
			", and enter it on the first page to make the first admin."
	}
	text += " This file is removed once the first admin is made.\n"
	return instancedir.WriteFileBeside(codes.shown.file, []byte(text))
}

// addressInWords is the address a browser at home opens Orpheum at, with this machine's address left
// for the person to fill in: on the port the compose file publishes when start names it.
func (codes runSetupCodes) addressInWords() string {
	if codes.reach.port <= 0 {
		return "http://<this machine's address>:<its HTTP port>"
	}
	return "http://<this machine's address>:" + strconv.Itoa(codes.reach.port)
}
