// SPDX-License-Identifier: AGPL-3.0-or-later

package api

import (
	"context"

	"github.com/kstenerud/orpheum/internal/core/auth"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
)

// An admin's page is built of sections that each read their own endpoint. Its first read carries
// what its other sections read, each as its own endpoint answers it, so the page waits on one
// request (the client-server audit's finding 10, principles §30). Each section stays fresh at its
// own endpoint: its poll and a write's refresh read there, and a plain read carries none of this.
//
// GET /diagnostics and GET /users are sent gzipped, and so carry no credential (D342): the invitations'
// links and the secrets' state stay their own reads, which are not compressed. The Diagnostics index
// has no facts of its own: its read is its sections alone.

// SectionsInput asks a page's first read for what the page's other sections read.
type SectionsInput struct {
	IsSections bool `doc:"Also what the page's other sections read, each as its own endpoint answers it (sections): the page's first read, not their polls" query:"sections"` //nolint:lll // one struct tag
}

// DiagnosticsSectionsBody is what the Diagnostics index's rows read, each as its endpoint answers it.
type DiagnosticsSectionsBody struct {
	// ResourceUse is GET /system/resource-use's answer.
	ResourceUse ResourceUseOutputBody `json:"resourceUse"`
	// ProblemReports is GET /problem-reports?limit=500's answer: its first page.
	ProblemReports ProblemReportsOutputBody `json:"problemReports"`
}

// diagnosticsSections is what the Diagnostics index's rows read.
func (server *Server) diagnosticsSections(
	ctx context.Context, dependencies *Dependencies,
) (*DiagnosticsSectionsBody, error) {
	use, err := server.resourceUse(ctx, dependencies)
	if err != nil {
		return nil, err
	}
	problems, err := server.problemReportsListed(ctx, dependencies, PageInput{Limit: pageLimitMax})
	if err != nil {
		return nil, err
	}
	return &DiagnosticsSectionsBody{ResourceUse: use.Body, ProblemReports: problems.Body}, nil
}

// UserPageInput asks for a user's page, and, for its first read, its sections'.
type UserPageInput struct {
	UserInput
	SectionsInput
}

// UserSectionsBody is what a user's page's other sections read.
type UserSectionsBody struct {
	// Devices is GET /users/{id}/devices' answer.
	Devices DevicesOutputBody `json:"devices"`
	// Roles is GET /roles' answer: the roles to choose the person's from.
	Roles RolesOutputBody `json:"roles"`
}

// userSections is what a user's page's other sections read, for the admin principal.
func (server *Server) userSections(
	ctx context.Context, dependencies *Dependencies, userID int64, principal auth.Principal,
) (*UserSectionsBody, error) {
	devices, err := server.devicesOf(ctx, dependencies, userID, principal.DeviceID)
	if err != nil {
		return nil, err
	}
	roles, err := server.rolesListed(ctx, dependencies)
	if err != nil {
		return nil, err
	}
	return &UserSectionsBody{Devices: devices.Body, Roles: roles.Body}, nil
}

// UsersSectionsBody is what the Users page's other sections read: the roles. The invitations, which
// carry their links (D342), are read on their own.
type UsersSectionsBody struct {
	// Roles is GET /roles' answer.
	Roles RolesOutputBody `json:"roles"`
}

// usersSections is what the Users page's other sections read.
func (server *Server) usersSections(ctx context.Context, dependencies *Dependencies) (*UsersSectionsBody, error) {
	roles, err := server.rolesListed(ctx, dependencies)
	if err != nil {
		return nil, err
	}
	return &UsersSectionsBody{Roles: roles.Body}, nil
}

// withSections is sections read, or nil, logged, when a part of them cannot be read: the page's own
// answer still comes, and each section reads its own endpoint.
func withSections[T any](
	ctx context.Context, server *Server, isAsked bool, read func() (*T, error),
) *T {
	if !isAsked {
		return nil
	}
	sections, err := read()
	if err != nil {
		server.logger.WarnContext(ctx,
			"a page's sections were left out of its first read; each reads its own",
			slogx.EventKey, "pageSectionsOmitted", "err", err)
		return nil
	}
	return sections
}
