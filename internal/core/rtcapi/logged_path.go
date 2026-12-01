// SPDX-License-Identifier: AGPL-3.0-or-later

package rtcapi

import "strings"

// What LoggedPath puts in a credential's place.
const (
	loggedToken = "(token)"
	loggedGrant = "(grant)"
)

// LoggedPath is a request's path as a log line may say it, the one way over HTTP and over WebRTC
// alike: under a path whose next segment is a bearer credential (D194), a playback's token, which
// admits its film's bytes and its reports, or an AirPlay grant (D473), that segment is put out and
// what follows it, the file asked for, is kept. The API's
// TestLoggedPath_HidesTheSecretOfEveryRouteThatCarriesOne holds every route its table names a token
// or a grant in to it.
func LoggedPath(path string) string {
	for _, part := range []struct{ prefix, name string }{
		{"/api/v1/playback/", loggedToken},
		{"/api/v1/bytes/media/chunks/", loggedToken},
		{"/api/v1/bytes/media/direct/", loggedToken},
		{"/api/v1/bytes/media/sub/", loggedToken},
		{"/api/v1/bytes/media/g/", loggedGrant},
	} {
		rest, isUnder := strings.CutPrefix(path, part.prefix)
		if !isUnder || rest == "" {
			continue
		}
		_, after, hasMore := strings.Cut(rest, "/")
		if !hasMore {
			return part.prefix + part.name
		}
		return part.prefix + part.name + "/" + after
	}
	return path
}
