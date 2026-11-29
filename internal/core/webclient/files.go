// SPDX-License-Identifier: AGPL-3.0-or-later

package webclient

import (
	"embed"
	"io/fs"
	"regexp"
	"strconv"
)

// dist holds the built web client once `make build` has copied it in; in a clone it holds only
// the placeholder that keeps the directory, so every build compiles.
//
//go:embed all:dist
var dist embed.FS

// Files is the built web client, or false when this binary was built without it.
func Files() (fs.FS, bool) {
	return builtClient(dist)
}

// builtClient is the client inside embedded, or false when there is no index.html to serve.
func builtClient(embedded fs.FS) (fs.FS, bool) {
	files, err := fs.Sub(embedded, "dist")
	if err != nil {
		return nil, false
	}
	if _, err := fs.Stat(files, "index.html"); err != nil {
		return nil, false
	}
	return files, true
}

// scriptNamePattern finds the built client's own script in its index.html: Vite names it by a hash
// of what it holds, so a client built from other code has another name.
var scriptNamePattern = regexp.MustCompile(`<script[^>]*\ssrc="/assets/(index-[A-Za-z0-9_-]+\.js)"`)

// ScriptName is the name of the built client's own script, "index-DCLi77_b.js", which a page
// running it can compare with the server's to know it is out of date; "" when files has none.
func ScriptName(files fs.FS) string {
	index, err := fs.ReadFile(files, "index.html")
	if err != nil {
		return ""
	}
	found := scriptNamePattern.FindSubmatch(index)
	if found == nil {
		return ""
	}
	return string(found[1])
}

// loaderMajorPattern finds the major of the loader interface the built client speaks, which its
// build writes into its index.html's head (web/apps/web/src/loader-interface.ts,
// loaderMajorMetaName).
var loaderMajorPattern = regexp.MustCompile(`<meta\s+name="orpheum-loader-major"\s+content="([0-9]{1,4})"`)

// LoaderMajor is the major of the discovery's loader interface the built client in files speaks,
// which the core states in its answer to the compatibility question (D586 §6), so that a loader of
// another is refused in words before it runs the client; false when files names none, as a client
// built before it was named does.
func LoaderMajor(files fs.FS) (int, bool) {
	index, err := fs.ReadFile(files, "index.html")
	if err != nil {
		return 0, false
	}
	found := loaderMajorPattern.FindSubmatch(index)
	if found == nil {
		return 0, false
	}
	major, err := strconv.Atoi(string(found[1]))
	return major, err == nil
}
