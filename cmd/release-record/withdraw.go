// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"errors"
	"flag"
	"fmt"
	"io"
	"strings"
	"time"

	"github.com/kstenerud/orpheum/discovery/release"
)

// withdrawing is what the withdrawal flags name (D852): a release to withdraw, why, and the owner's
// advice, or one whose withdrawal is undone.
type withdrawing struct {
	tag, why, advice, words, restore string
}

// withdrawalFlags registers --withdraw, --why, --advice, --advice-text and --restore on flags, and is
// what they are parsed into.
func withdrawalFlags(flags *flag.FlagSet) *withdrawing {
	var each withdrawing
	flags.StringVar(&each.tag, "withdraw", "", "a release to withdraw, v0.10.0: the latest moves back to the "+
		"newest release not withdrawn, and a core on it tells its admins (D852)")
	flags.StringVar(&each.why, "why", "", "why the release is withdrawn, one line for an admin (with --withdraw)")
	flags.StringVar(&each.advice, "advice", "", "what an admin on the withdrawn release should do, never a default: "+
		"wait (a fix is coming), update (to a newer release not withdrawn), back=<tag> (to an older release), "+
		"stop (the server, until a fix), or own (--advice-text alone)")
	flags.StringVar(&each.words, "advice-text", "", "the owner's own advice, one line, alone or after a canned one; "+
		"--advice may then be omitted")
	flags.StringVar(&each.restore, "restore", "", "a withdrawn release whose withdrawal is undone")
	return &each
}

// isAsked is whether the flags ask for a withdrawal or a restoring rather than a release.
func (each *withdrawing) isAsked() bool {
	return each.tag != "" || each.restore != ""
}

// errWithdrawAndRestore is a run asked both to withdraw and to restore.
var errWithdrawAndRestore = errors.New("--withdraw and --restore are two runs, each its own signed record")

// run withdraws or restores in the record at path, at now, says how to sign it, and returns the exit
// status.
func (each *withdrawing) run(path string, now time.Time, stdout, stderr io.Writer) int {
	record, err := release.Read(path)
	var did string
	switch {
	case err != nil:
	case each.tag != "" && each.restore != "":
		err = errWithdrawAndRestore
	case each.restore != "":
		record, err = record.Restoring(each.restore, now)
		did = each.restore + " is no longer withdrawn"
	default:
		record, err = record.Withdrawing(each.tag, each.why, adviceOf(each.advice, each.words), now)
		did = each.tag + " is withdrawn"
	}
	if err == nil {
		err = release.Write(path, record)
	}
	if err != nil {
		return write(stderr, fmt.Sprintf("release-record: %v\n", err), exitFailure)
	}
	return write(stdout, fmt.Sprintf("%s: %s; latest %s, sequence %d\nCheck it, then %s", path, did, record.Latest,
		record.Sequence, howToSign(path)), exitSuccess)
}

// adviceOf is the advice --advice and --advice-text name: back=<tag> going back to tag, and the words
// alone the owner's own; neither is none, which Withdrawing refuses.
func adviceOf(canned, words string) release.Advice {
	kind, back, _ := strings.Cut(canned, "=")
	advice := release.Advice{Kind: release.AdviceKind(kind), Back: back, Words: words}
	if canned == "" && words != "" {
		advice.Kind = release.AdviceOwn
	}
	return advice
}
