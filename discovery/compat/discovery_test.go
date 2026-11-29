// SPDX-License-Identifier: AGPL-3.0-or-later

package compat_test

import (
	"testing"
	"testing/fstest"

	"github.com/kstenerud/orpheum/discovery/compat"
)

func TestLoaderMajor_IsTheLoaderInterfaceTheBuiltClientSpeaks(t *testing.T) {
	t.Parallel()
	built := fstest.MapFS{"index.html": {Data: []byte(
		`<!doctype html><head><meta name="orpheum-loader-major" content="3"></head>`,
	)}}
	if major, isNamed := compat.LoaderMajor(built); major != 3 || !isNamed {
		t.Errorf("compat.LoaderMajor = %d, %v, want 3, true", major, isNamed)
	}
	if major, isNamed := compat.LoaderMajor(fstest.MapFS{"index.html": {Data: []byte("<!doctype html>")}}); isNamed {
		t.Errorf("a client naming no loader major speaks %d", major)
	}
	if _, isNamed := compat.LoaderMajor(fstest.MapFS{}); isNamed {
		t.Error("files with no index.html name a loader major")
	}
}
