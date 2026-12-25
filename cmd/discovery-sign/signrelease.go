// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"errors"
	"fmt"
	"io"
	"maps"
	"os"
	"path/filepath"
	"slices"
	"strings"

	"github.com/kstenerud/orpheum/discovery/release"
	"github.com/kstenerud/orpheum/discovery/trust"
)

// securityNote says whether the record's newest release fixes a security problem.
func securityNote(record release.Record) string {
	for _, fix := range record.Pending {
		if fix.FixedIn == record.Latest && fix.Summary != "" {
			return "  security: this release fixes: " + fix.Summary +
				"\n            every older version is told to update."
		}
	}
	return "  security: none (an ordinary release)"
}

// withdrawnNote says each release the record withdraws, why, and the advice its admins are given
// (D852), each on lines of its own after a newline, so the owner signs a withdrawal seen: "" when it
// withdraws none.
func withdrawnNote(record release.Record) string {
	tags := slices.Sorted(maps.Keys(record.Withdrawn))
	var note strings.Builder
	for _, tag := range tags {
		withdrawal := record.Withdrawn[tag]
		fmt.Fprintf(&note, "\n  withdrawn: %s, since %s: %s\n             advice: %s", tag,
			trust.TimeText(withdrawal.At), withdrawal.Why, adviceText(withdrawal.Advice))
	}
	return note.String()
}

// adviceText is advice as the owner gave it: the canned fix, going back naming its release, then the
// owner's own words, quoted.
func adviceText(advice release.Advice) string {
	if advice.Kind == release.AdviceOwn {
		return fmt.Sprintf("%q", advice.Words)
	}
	text := string(advice.Kind)
	if advice.Kind == release.AdviceBack {
		text += " to " + advice.Back
	}
	if advice.Words != "" {
		text += fmt.Sprintf(", then %q", advice.Words)
	}
	return text
}

// signRecord signs, checks and keeps record, and publishes.
func (guide *guided) signRecord(place *folder, record release.Record) error {
	records := place.ledger()
	chain, isHeld, err := records.chain(trust.ChainPublisher)
	if err != nil || !isHeld {
		return errors.Join(err, errors.New("the folder's ledger holds no publisher chain: run the ceremony first"))
	}
	everyday := place.state.chainKeys(trust.ChainPublisher, trust.RoleEveryday)
	if len(everyday) == 0 {
		return errors.New("the folder holds no publisher everyday key")
	}
	names := make([]string, len(everyday))
	for index, key := range everyday {
		names[index] = key.Name
	}
	chosen := everyday[0].Name
	if len(everyday) > 1 {
		if chosen, err = guide.say.choose("Which everyday key signs it?", names, chosen); err != nil {
			return err
		}
	}
	key := everyday[slices.Index(names, chosen)]
	payload, err := record.Payload()
	if err != nil {
		return err
	}
	path := records.path("pending", fmt.Sprintf("release-%d-%d", record.RootVersion, record.Sequence))
	if mkdirErr := os.MkdirAll(filepath.Dir(path), 0o700); mkdirErr != nil {
		return mkdirErr
	}
	if writeErr := os.WriteFile(path, payload, 0o600); writeErr != nil {
		return writeErr
	}
	signed, err := guide.signWith(place, trust.NamespaceRelease, path, []keyEntry{key}, func(one trust.Signed) error {
		_, openErr := release.Open(one, chain)
		return openErr
	})
	if err != nil {
		return err
	}
	run := signing{now: guide.now, ledger: records, stdout: io.Discard}
	if err := guide.accept(run, string(trust.ChainPublisher), kindRelease, signed); err != nil {
		return err
	}
	if err := records.publish(place.join(publishDirectory)); err != nil {
		return err
	}
	guide.say.sayf("Signed, checked and kept in %s.", place.join(publishDirectory))
	return nil
}
