// SPDX-License-Identifier: AGPL-3.0-or-later

package compat

import (
	"io/fs"
	"regexp"
	"strconv"
)

// loaderMajorPattern finds the major of the loader interface the built client speaks, which its
// build writes into its index.html's head (web/apps/web/src/loader-interface.ts,
// loaderMajorMetaName).
var loaderMajorPattern = regexp.MustCompile(`<meta\s+name="orpheum-loader-major"\s+content="(\d{1,4})"`)

// LoaderMajor is the major of the discovery's loader interface the built client in files speaks,
// which a core, and a discovery that serves the client as its loader, state in their answers to the
// compatibility question (D586 §6), so that a loader of another is refused in words before it runs
// the client; false when files names none, as a client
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

// DiscoveryWords is what a discovery of release tells a person of each verdict, the one wording of
// every discovery, a household's own and a hosted one. It names no link to
// recover by: a page reloads itself, and the person who runs the discovery updates it on its server.
func DiscoveryWords(release string) Words {
	return func(verdict Verdict, asker Role) (said, recovery string) {
		thing := "page"
		switch asker {
		case RoleNative:
			thing = "app"
		case RoleCore:
			thing = "server"
		case RoleUnknown, RoleWebClient, RoleLoader, RoleDiscovery:
		}
		switch verdict {
		case VerdictOK:
			return "This " + thing + " works with this discovery server, which runs " + release + ".", ""
		case VerdictAskerTooOld:
			switch asker {
			case RoleCore:
				return "This server is older than this discovery server can work with. Update it.", ""
			case RoleNative:
				return "This app is older than this discovery server can work with. Update the app.", ""
			case RoleUnknown, RoleWebClient, RoleLoader, RoleDiscovery:
			}
			return "This page is older than this discovery server can work with. Reload it to get the newest.", ""
		case VerdictAnswererTooOld:
			return "This discovery server runs " + release + ", older than this " + thing +
				" works with. Ask the person who runs it to update it.", ""
		case VerdictUnknown:
		}
		return "This discovery server runs " + release + ", and could not tell whether it works with this " +
			thing + ". Reload it, or ask the person who runs the discovery server.", ""
	}
}
