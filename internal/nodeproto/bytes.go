// SPDX-License-Identifier: AGPL-3.0-or-later

package nodeproto

import (
	"encoding/base64"
	"net/url"
	"strconv"
)

// QueryFileID is the byte socket's query naming the core's id of the file asked for (BytesFile).
const QueryFileID = "fileId"

// PathBytesFile is the node byte socket's route for a file's bytes (cut-a §4).
const PathBytesFile = "/bytes/v1/file"

// BytesFile names a file on the byte socket: RootPath, one of the node's roots as its hello named
// it; Path, the file's path relative to that root, as bytes, so a name that is not UTF-8 travels
// intact (D49); and PayloadHash, the payload hash in hex the core knows the file by (D179, D100).
// FileID, from
// protocol 88, is the core's id of the file, which the node's lines of it name, so they join the
// core's (proposals-2026-12-02 E4); 0, from a core of 87, names none.
type BytesFile struct {
	RootPath    string `json:"rootPath"`
	Path        []byte `json:"path"`
	PayloadHash string `json:"payloadHash"`
	FileID      int64  `json:"fileId,omitempty"`
}

// HeaderStalledRoot names, on the byte socket's 504, the root whose disk did not answer an open of
// the file asked for, or holds a reading that has not returned (D233 §10): the core makes it
// unavailable.
const HeaderStalledRoot = "X-Orpheum-Stalled-Root"

// Target is the file's path and query on the byte socket; Path travels as unpadded base64url.
func (file BytesFile) Target() string {
	query := url.Values{
		"rootPath": {file.RootPath}, queryPath: {base64.RawURLEncoding.EncodeToString(file.Path)},
		"payloadHash": {file.PayloadHash},
	}
	if file.FileID > 0 {
		query.Set(QueryFileID, strconv.FormatInt(file.FileID, 10))
	}
	return PathBytesFile + "?" + query.Encode()
}
