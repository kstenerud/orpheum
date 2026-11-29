// SPDX-License-Identifier: AGPL-3.0-or-later

package api

import (
	"strconv"
	"testing"
)

func TestCompat_TheCoreSpeaksTheAPIItsPrefixNames(t *testing.T) {
	t.Parallel()
	if Prefix != "/api/v"+strconv.Itoa(apiMajor) || documentVersion != strconv.Itoa(apiMajor) {
		t.Errorf("the core says it speaks API %d, but serves %s and documents version %s",
			apiMajor, Prefix, documentVersion)
	}
}
