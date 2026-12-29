// SPDX-License-Identifier: AGPL-3.0-or-later

package byteserver

import (
	"net/url"
	"strings"
	"testing"

	"github.com/kstenerud/orpheum/internal/nodeproto"
)

// A listing's request reads back as the core sent it, each choice of files and counts, and a query
// that says neither, a core of an older protocol's, lists folders with their counts and no files
// (file-picker.md §4).
func TestFoldersRequest_ReadsBackAsSentAndUnsaidListsFoldersWithTheirCounts(t *testing.T) {
	t.Parallel()
	for _, sent := range []nodeproto.FoldersRequest{
		{Path: "/media/films"},
		{Path: "/media/a b", IncludesFiles: true},
		{Path: "/media", OmitsCounts: true},
		{Path: "/media", IncludesFiles: true, OmitsCounts: true},
	} {
		target, err := url.Parse(sent.Target())
		if err != nil {
			t.Fatal(err)
		}
		if read, err := foldersRequestOf(target.Query()); err != nil || read != sent ||
			!strings.HasPrefix(target.Path, nodeproto.PathBytesFolders) {
			t.Errorf("%+v sent as %s reads back as %+v, %v", sent, target, read, err)
		}
	}
	read, err := foldersRequestOf(url.Values{"path": {"/media"}})
	if want := (nodeproto.FoldersRequest{Path: "/media"}); err != nil || read != want {
		t.Errorf("a query naming the path alone: %+v, %v; want %+v", read, err, want)
	}
	if _, err := foldersRequestOf(url.Values{"path": {"/media"}, "includesFiles": {"maybe"}}); err == nil {
		t.Error("a query whose includesFiles is neither true nor false was read")
	}
}
