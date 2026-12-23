// SPDX-License-Identifier: AGPL-3.0-or-later

package api

import (
	"context"

	"github.com/kstenerud/orpheum/internal/core/auth"
	"github.com/kstenerud/orpheum/internal/core/playback"
)

// requireSignedInReachingFile is requireSignedIn for a request about one file, which must be in a
// library the person reaches: one that is not is answered as a file that does not exist
// (D243 §4).
func (server *Server) requireSignedInReachingFile(
	ctx context.Context, authorization string, fileID int64,
) (*Dependencies, auth.Principal, error) {
	dependencies, principal, err := server.requireSignedIn(ctx, authorization)
	if err != nil {
		return nil, principal, err
	}
	if err = dependencies.Browser.ReachFile(ctx, principal.Reach, fileID); err != nil {
		return nil, principal, server.playbackError(ctx, "reach a file", err)
	}
	return dependencies, principal, nil
}

// requireSignedInReachingItem is requireSignedIn for a request about one title or series, which
// must be in a library the person reaches: one that is not is answered by errorOf as an item that
// does not exist (D243 §4).
func (server *Server) requireSignedInReachingItem(
	ctx context.Context, authorization string, itemID int64,
	errorOf func(ctx context.Context, what string, err error) error,
) (*Dependencies, auth.Principal, error) {
	dependencies, principal, err := server.requireSignedIn(ctx, authorization)
	if err != nil {
		return nil, principal, err
	}
	if err = dependencies.Browser.ReachItem(ctx, principal.Reach, itemID); err != nil {
		return nil, principal, errorOf(ctx, "reach an item", err)
	}
	return dependencies, principal, nil
}

// viewerOfFile is the Watch Together viewer whose membership credential, among credentials, belongs
// to a session playing fileID, held as viewerHolder holds one: the host's reach, the group's film
// alone, and the viewer's person, 0 for a guest by link. A guest of the session reads what anyone
// may of the group's film, as its Up next and artwork are read (D754 §6); false where no credential
// is such a viewer's.
func (server *Server) viewerOfFile(
	ctx context.Context, fileID int64, credentials ...string,
) (*Dependencies, playback.Holder, bool) {
	dependencies, err := server.readyDependencies()
	if err != nil {
		return nil, playback.Holder{}, false
	}
	for _, credential := range credentials {
		held, isViewer := server.viewerHolder(ctx, dependencies, credential)
		if isViewer && held.OnlyFileID == fileID {
			return dependencies, held, true
		}
	}
	return nil, playback.Holder{}, false
}

// fileReader is who a request about one file is: the person signed in, or a Watch Together viewer
// of the session playing it (viewerOfFile), whose person is UserID, 0 for a guest by link.
type fileReader struct {
	UserID   int64
	IsViewer bool
}

// requireSignedInOrViewingFile is requireSignedInReachingFile that takes a Watch Together viewer of
// the session playing fileID too, by the membership credential its Authorization carries
// (viewerOfFile), whatever the viewer's own person reaches.
func (server *Server) requireSignedInOrViewingFile(
	ctx context.Context, authorization string, fileID int64,
) (*Dependencies, fileReader, error) {
	dependencies, viewer, isViewer := server.viewerOfFile(ctx, fileID, bearerToken(authorization))
	if isViewer {
		return dependencies, fileReader{UserID: viewer.RecordsForUserID, IsViewer: true}, nil
	}
	dependencies, principal, err := server.requireSignedInReachingFile(ctx, authorization, fileID)
	if err != nil {
		return nil, fileReader{}, err
	}
	return dependencies, fileReader{UserID: principal.UserID}, nil
}
