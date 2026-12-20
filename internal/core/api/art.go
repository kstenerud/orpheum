// SPDX-License-Identifier: AGPL-3.0-or-later

package api

import (
	"context"
	"encoding/hex"
	"errors"
	"net/http"
	"strings"

	"github.com/danielgtaylor/huma/v2"

	"github.com/kstenerud/orpheum/internal/core/artwork"
	"github.com/kstenerud/orpheum/internal/nodeproto"
)

// ArtInput asks for one size of one image.
type ArtInput struct {
	MediaCredentials
	SourceSha256 string `doc:"The image's hash, from a title's artwork" path:"sourceSha256" pattern:"^[0-9a-f]{64}$"`
	Variant      string `doc:"A size and a format: portrait-m.webp, landscape-l.jpeg" path:"variant"`
}

// ArtOutput is the image, or a temporary redirect to the nearest size while the one asked for
// is made.
type ArtOutput struct {
	Status       int
	ContentType  string `header:"Content-Type"`
	CacheControl string `header:"Cache-Control"`
	Location     string `header:"Location"`
	Body         []byte
}

func (server *Server) registerArt() {
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "getArt", Method: http.MethodGet, Path: "/bytes/art/{sourceSha256}/{variant}",
		Summary: "One size of one image, in WebP or JPEG (D212)", Tags: []string{tagBrowse},
		Responses: map[string]*huma.Response{
			"200": {Description: "The image", Content: map[string]*huma.MediaType{
				webpType: {}, "image/jpeg": {},
			}},
			"307": {Description: "The nearest size, while this one is made or when it cannot be"},
		},
		Extensions: callableBy(capabilityMedia, schemeSession, schemeMedia, schemeMembership),
	}, server.getArt)
}

func (server *Server) getArt(ctx context.Context, input *ArtInput) (*ArtOutput, error) {
	sizeName, format, found := strings.Cut(input.Variant, ".")
	if !found {
		return nil, newError(http.StatusNotFound, CodeNotFound, "no such image")
	}
	dependencies, err := server.artReached(ctx, input)
	if err != nil {
		return nil, err
	}
	image, err := dependencies.Artwork.Serve(ctx, input.SourceSha256, nodeproto.ArtSizeName(sizeName), format)
	if errors.Is(err, artwork.ErrNoArt) {
		return nil, newError(http.StatusNotFound, CodeNotFound, "no such image")
	}
	if err != nil {
		return nil, server.logInternalError(ctx, "serve an image", err)
	}
	if image.RedirectName != "" {
		return &ArtOutput{
			Status: http.StatusTemporaryRedirect, CacheControl: cacheNever,
			Location: Prefix + "/bytes/art/" + input.SourceSha256 + "/" + image.RedirectName,
		}, nil
	}
	return &ArtOutput{
		Status: http.StatusOK, ContentType: "image/" + format, CacheControl: cacheImmutable, Body: image.Bytes,
	}, nil
}

// artReached is the server's dependencies where the image input asks for is one its asker may see:
// one an item of a library the person reaches holds (D243 §4), or the poster of the film a Watch
// Together session plays, to its viewer, a guest by link alone among them (D762). Any other is
// answered as one that does not exist; with neither a sign-in nor a viewer's membership, the
// sign-in's refusal.
func (server *Server) artReached(ctx context.Context, input *ArtInput) (*Dependencies, error) {
	dependencies, principal, signInErr := server.requireSignedInForMedia(ctx, input.MediaCredentials)
	if signInErr == nil {
		sourceSha256, decodeErr := hex.DecodeString(input.SourceSha256)
		isReached, err := dependencies.Browser.ReachArt(ctx, principal.Reach, sourceSha256)
		if err != nil {
			return nil, server.logInternalError(ctx, "read who reaches an image", err)
		}
		if decodeErr == nil && isReached {
			return dependencies, nil
		}
	}
	viewersDependencies, isViewers := server.viewersPoster(input)
	switch {
	case isViewers:
		return viewersDependencies, nil
	case signInErr != nil && viewersDependencies == nil:
		return nil, signInErr
	default:
		return nil, newError(http.StatusNotFound, CodeNotFound, "no such image")
	}
}

// viewersPoster is the server's dependencies and whether the image input asks for is the poster of
// the film the session of a viewer's membership its credentials carry plays; nil dependencies where
// they carry no viewer's.
func (server *Server) viewersPoster(input *ArtInput) (*Dependencies, bool) {
	dependencies, err := server.readyDependencies()
	if err != nil {
		return nil, false
	}
	var isViewer bool
	for _, credential := range []string{
		bearerToken(input.Authorization), input.ViewerHeader, input.viewerCookie(),
	} {
		if credential == "" {
			continue
		}
		viewer, found := dependencies.Together.ViewerOf(credential)
		if !found {
			continue
		}
		isViewer = true
		if viewer.PosterSha256 != "" && viewer.PosterSha256 == input.SourceSha256 {
			return dependencies, true
		}
	}
	if !isViewer {
		return nil, false
	}
	return dependencies, false
}
