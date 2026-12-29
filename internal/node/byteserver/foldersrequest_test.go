// SPDX-License-Identifier: AGPL-3.0-or-later

package byteserver

import (
	"net/url"
	"reflect"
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
		{
			Path: "/media", IncludesFiles: true, FileKinds: []nodeproto.FileKind{nodeproto.FileKindVideo},
			FileExtensions: []string{"srt", "NFO"},
		},
	} {
		target, err := url.Parse(sent.Target())
		if err != nil {
			t.Fatal(err)
		}
		if read, err := foldersRequestOf(target.Query()); err != nil || !reflect.DeepEqual(read, sent) ||
			!strings.HasPrefix(target.Path, nodeproto.PathBytesFolders) {
			t.Errorf("%+v sent as %s reads back as %+v, %v", sent, target, read, err)
		}
	}
	read, err := foldersRequestOf(url.Values{"path": {"/media"}})
	if want := (nodeproto.FoldersRequest{Path: "/media"}); err != nil || !reflect.DeepEqual(read, want) {
		t.Errorf("a query naming the path alone: %+v, %v; want %+v", read, err, want)
	}
	if _, err := foldersRequestOf(url.Values{"path": {"/media"}, "includesFiles": {"maybe"}}); err == nil {
		t.Error("a query whose includesFiles is neither true nor false was read")
	}
}

// A kind of file the node does not know, and an extension with its dot or none, are refused, never
// read as listing every file (D884 §7).
func TestFoldersRequest_RefusesAnUnknownKindOfFileAndAnExtensionThatIsNotOne(t *testing.T) {
	t.Parallel()
	for _, query := range []url.Values{
		{"path": {"/media"}, nodeproto.QueryFileKind: {"hologram"}},
		{"path": {"/media"}, nodeproto.QueryFileExtension: {".mkv"}},
		{"path": {"/media"}, nodeproto.QueryFileExtension: {""}},
	} {
		if read, err := foldersRequestOf(query); err == nil {
			t.Errorf("%v was read as %+v", query, read)
		}
	}
}
