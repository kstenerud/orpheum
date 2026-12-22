// SPDX-License-Identifier: AGPL-3.0-or-later

package discovery

import (
	"context"
	"fmt"
	"maps"
	"strings"

	"github.com/kstenerud/orpheum/discovery/compat"
	"github.com/kstenerud/orpheum/discovery/discoveryproto"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
)

// askDiscoveryCompat asks the discovery at issuer "are we compatible?" (D586 §6), with the release
// check, and keeps what it speaks and runs in the core's Status, so that a release it cannot serve is
// held back (D586 §4). It reads the answer in any version it knows (compat.ReadAnswer, D785 §1).
// Every discovery before D586 lacks the route: its not-found leaves what it speaks unknown, and an
// unknown discovery holds nothing back. One that answers what this core cannot read, a version newer
// than it knows or no discovery's answer, is a problem an admin is told of, and holds every release
// back until it is read (D785 §5): what it can serve is not known, and a release offered blind may
// be one it cannot. A discovery that cannot be reached keeps what it last said: the next check asks
// again.
func (service *Service) askDiscoveryCompat(ctx context.Context, issuer string) {
	if issuer == "" {
		return
	}
	major := discoveryproto.ProtocolMajor
	question := compat.QueryOf(compat.Question{
		Role: compat.RoleCore, Release: service.parts.Version,
		Speaks: compat.Speaks{compat.BoundaryDiscoveryCore: compat.RangeOf(major, major)},
	}, int(service.parts.Clock.Now().Unix()%1000))
	body, isFound, err := service.fetch(ctx, strings.TrimSuffix(issuer, "/")+compat.Path+"?"+question.Encode())
	if err != nil {
		service.parts.Logger.WarnContext(ctx, "discovery: could not ask the discovery what it speaks; "+
			"what it last said is kept",
			slogx.EventKey, "discoveryCompatUnasked", "err", err)
		return
	}
	answer, unreadable := compat.Answer{}, ""
	if isFound {
		read, version, readErr := compat.ReadAnswer(body)
		switch {
		case readErr != nil && version > compat.Version:
			unreadable = fmt.Sprintf("the discovery answered what it speaks in version %d of the answer, "+
				"newer than this server reads, so no release is offered until it is read", version)
		case readErr != nil:
			unreadable = "the discovery's answer of what it speaks cannot be read, so no release is offered " +
				"until it can"
		case read.Role != compat.RoleDiscovery:
			unreadable = "the discovery answered what it speaks as a " + string(read.Role) +
				", not as a discovery, so no release is offered until it answers as one"
		default:
			answer = read
		}
		if unreadable != "" {
			service.parts.Logger.WarnContext(ctx,
				"discovery: the discovery's answer of what it speaks cannot be read; "+
					"every release is held back", slogx.EventKey, "discoveryCompatUnreadable", "err", readErr,
				"role", string(read.Role))
		}
	}
	service.mutex.Lock()
	defer service.mutex.Unlock()
	if service.status.Issuer == issuer {
		service.status.DiscoveryRelease, service.status.DiscoverySpeaks = answer.Release, nil
		if isFound && unreadable == "" {
			service.status.DiscoverySpeaks = maps.Clone(answer.Speaks)
		}
		service.discoveryUnreadable = unreadable
	}
}
