// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"bufio"
	"bytes"
	"errors"
	"fmt"
	"strings"
)

// ErrNotAStatusFile is a dpkg status file that names no installed package, or one without its name,
// version or architecture: one cut short or not dpkg's.
var ErrNotAStatusFile = errors.New("not a dpkg status file")

// installedStatus is the last word of a package's Status field when it is installed: "install ok
// installed". A package removed with its configuration kept, or half installed, is not in the image.
const installedStatus = "installed"

// debComponents are the Debian packages the dpkg status file contents says are installed, each a
// component with a pkg:deb/debian purl naming its architecture (D812 §6).
func debComponents(contents []byte) ([]component, error) {
	var components []component
	for stanza := range bytes.SplitSeq(bytes.ReplaceAll(contents, []byte("\r\n"), []byte("\n")), []byte("\n\n")) {
		fields := stanzaFields(stanza)
		if len(fields) == 0 || !isInstalled(fields["Status"]) {
			continue
		}
		name, version, architecture := fields["Package"], fields["Version"], fields["Architecture"]
		if name == "" || version == "" || architecture == "" {
			return nil, fmt.Errorf("an installed package %q of version %q for %q: %w", name, version, architecture,
				ErrNotAStatusFile)
		}
		purl := withVersion("pkg:deb/debian/"+purlSegment(name), version) + "?arch=" + purlSegment(architecture)
		components = append(components, library(name, version, purl))
	}
	if len(components) == 0 {
		return nil, fmt.Errorf("no installed package: %w", ErrNotAStatusFile)
	}
	return components, nil
}

// stanzaFields are the fields of one stanza of a status file, by name: a line continuing the one
// before it, which starts with a space or a tab, is no field of its own.
func stanzaFields(stanza []byte) map[string]string {
	fields := map[string]string{}
	lines := bufio.NewScanner(bytes.NewReader(stanza))
	lines.Buffer(nil, len(stanza)+1)
	for lines.Scan() {
		line := lines.Text()
		if line == "" || line[0] == ' ' || line[0] == '\t' {
			continue
		}
		if name, value, isField := strings.Cut(line, ":"); isField {
			fields[name] = strings.TrimSpace(value)
		}
	}
	return fields
}

// isInstalled is whether status, a Status field's "<want> <flag> <state>", is a package installed.
func isInstalled(status string) bool {
	words := strings.Fields(status)
	return len(words) == 3 && words[2] == installedStatus
}
