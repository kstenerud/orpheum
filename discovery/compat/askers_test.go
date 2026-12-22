// SPDX-License-Identifier: AGPL-3.0-or-later

package compat_test

import (
	"slices"
	"strconv"
	"strings"
	"testing"

	"github.com/kstenerud/orpheum/discovery/compat"
)

func TestAskers_CountsByVersionRoleAndReleaseAndSaysWhenACountIsWorthLogging(t *testing.T) {
	t.Parallel()
	var askers compat.Askers
	question := compat.Question{AnswerVersion: 1, Role: compat.RoleWebClient, Release: "v0.8.44"}
	var logged []int
	for range 9 {
		asker, count, isLogged := askers.Count(question)
		if asker != (compat.Asker{AnswerVersion: 1, Role: compat.RoleWebClient, Release: "v0.8.44"}) {
			t.Fatalf("the asker was counted as %+v", asker)
		}
		if isLogged {
			logged = append(logged, count)
		}
	}
	if !slices.Equal(logged, []int{1, 2, 4, 8}) {
		t.Errorf("the counts worth logging were %v, want 1 2 4 8", logged)
	}
	askers.Count(compat.Question{AnswerVersion: 2, Role: compat.RoleWebClient, Release: "v0.9.0"})
	if counts := askers.Counts(); len(counts) != 2 ||
		counts[compat.Asker{AnswerVersion: 2, Role: compat.RoleWebClient, Release: "v0.9.0"}] != 1 {
		t.Errorf("the counts are %v", counts)
	}
}

func TestAskers_HoldAnAskersClaimToWhatAReleaseIsAndToABoundedNumberOfKinds(t *testing.T) {
	t.Parallel()
	var askers compat.Askers
	asker, _, _ := askers.Count(compat.Question{Release: "v1\n<script>" + strings.Repeat("9", 100)})
	if asker.Release != ("v1script" + strings.Repeat("9", 32)) {
		t.Errorf("a release claimed as garbage was counted as %q", asker.Release)
	}
	for kind := range 300 {
		asker, _, _ = askers.Count(compat.Question{Release: "v" + strconv.Itoa(kind)})
	}
	if asker.Release != compat.OtherRelease || len(askers.Counts()) > 257 {
		t.Errorf("past the cap a new kind was counted as %q, with %d kinds", asker.Release, len(askers.Counts()))
	}
}
