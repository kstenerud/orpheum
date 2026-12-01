// SPDX-License-Identifier: AGPL-3.0-or-later

package discovery

import (
	"context"
	"maps"
	"net/url"
	"strconv"
	"strings"

	"github.com/kstenerud/orpheum/discovery/compat"
	"github.com/kstenerud/orpheum/discovery/discoveryproto"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
	"github.com/kstenerud/orpheum/pkg/strictjson"
)

// askDiscoveryCompat asks the discovery at issuer "are we compatible?" (D586 §6), with the release
// check, and keeps what it speaks and runs in the core's Status, so that a release it cannot serve is
// held back (D586 §4). Every discovery before D586 lacks the route: its not-found, and an answer that
// cannot be read, leave what it speaks unknown, and an unknown discovery holds nothing back. A
// discovery that cannot be reached keeps what it last said: the next check asks again.
func (service *Service) askDiscoveryCompat(ctx context.Context, issuer string) {
	if issuer == "" {
		return
	}
	major := strconv.Itoa(discoveryproto.ProtocolMajor)
	question := url.Values{
		"compat": {strconv.Itoa(compat.Version)}, "role": {string(compat.RoleCore)},
		"release": {service.parts.Version}, "speaks": {"discovery-core:" + major + "-" + major},
	}
	body, isFound, err := service.fetch(ctx, strings.TrimSuffix(issuer, "/")+compat.Path+"?"+question.Encode())
	if err != nil {
		service.parts.Logger.WarnContext(ctx, "discovery: could not ask the discovery what it speaks; "+
			"what it last said is kept",
			slogx.EventKey, "discoveryCompatUnasked", "err", err)
		return
	}
	var answer compat.AnswerV1
	if !isFound || strictjson.Unmarshal(body, &answer) != nil || answer.Compat != compat.Version ||
		answer.Role != compat.RoleDiscovery {
		answer = compat.AnswerV1{}
	}
	service.mutex.Lock()
	defer service.mutex.Unlock()
	if service.status.Issuer == issuer {
		service.status.DiscoveryRelease, service.status.DiscoverySpeaks = answer.Release, maps.Clone(answer.Speaks)
	}
}
