// SPDX-License-Identifier: AGPL-3.0-or-later

package problemreport

import (
	"context"
	"crypto/tls"
	"crypto/x509"
	"errors"
	"fmt"
	"net"
	"net/url"
	"strings"

	"github.com/kstenerud/orpheum/internal/core/discovery"
	"github.com/kstenerud/orpheum/internal/core/ownrelay"
	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
)

// The names a report gives the household's own relay and discovery, listed after the nodes.
const (
	ownRelayName     = "own relay"
	ownDiscoveryName = "own discovery"
)

// noOwnRelay is why a core that paired no relay of its own has no relay's log: the paid relay, which
// serves many households, is not one, and is never asked (D524 §1; proposals-2026-12-02 E3d).
const noOwnRelay = "no own relay is paired; a paid relay is never asked"

// noDiscovery is why a core enrolled with no discovery has no discovery's log.
const noDiscovery = "the core is enrolled with no discovery"

// hostedDiscovery is why a core whose discovery does not say it is a household's own has no
// discovery's log: it is its operator's, and never asked (D524 §1, D638).
const hostedDiscovery = "the core's discovery is a hosted service, never asked (D524 §1)"

// OwnRelay is the household's own relay as a report asks it: ownrelay.Service, which asks the relay
// it paired alone, by the key it pinned, and says ownrelay.ErrNoRelay with none paired.
type OwnRelay interface {
	RecentLog(ctx context.Context) (nodeproto.RecentLog, error)
}

// OwnDiscovery is the core's discovery as a report asks it: discovery.Service. The keeper asks it
// only while its Status is a household's own (Status.IsOwnDiscovery): the discovery said so (D638).
type OwnDiscovery interface {
	Status() discovery.Status
	RecentLog(ctx context.Context) (nodeproto.RecentLog, error)
}

// OwnServices are what a report asks beside the nodes; a nil one is a core that has none.
type OwnServices struct {
	Relay     OwnRelay
	Discovery OwnDiscovery
}

// AskOwnServices has each report from now on ask services for their recent logs, as it asks the
// nodes (proposals-2026-12-02 E3d). They are opened after the keeper; a keeper never handed them (a
// test's, a report made on the command line) neither asks nor names them.
func (keeper *Keeper) AskOwnServices(services OwnServices) {
	keeper.own.Store(&services)
}

// ownAsks ask the household's own relay and discovery, each to its components; none before
// AskOwnServices.
func (keeper *Keeper) ownAsks() []func(context.Context) []gatheredComponent {
	services := keeper.own.Load()
	if services == nil {
		return nil
	}
	return []func(context.Context) []gatheredComponent{
		func(ctx context.Context) []gatheredComponent { return keeper.ownRelayComponents(ctx, services.Relay) },
		func(ctx context.Context) []gatheredComponent {
			return keeper.ownDiscoveryComponents(ctx, services.Discovery)
		},
	}
}

// ownRelayComponents are the own relay's recent log, or why it gave none.
func (keeper *Keeper) ownRelayComponents(ctx context.Context, relay OwnRelay) []gatheredComponent {
	if relay == nil {
		return []gatheredComponent{{Name: ownRelayName, Absent: noOwnRelay}}
	}
	return keeper.askOwn(ctx, ownRelayName, relay.RecentLog)
}

// ownDiscoveryComponents are the own discovery's recent log, or why it gave none: a hosted one is
// not asked.
func (keeper *Keeper) ownDiscoveryComponents(ctx context.Context, found OwnDiscovery) []gatheredComponent {
	absent := func(why string) []gatheredComponent {
		return []gatheredComponent{{Name: ownDiscoveryName, Absent: why}}
	}
	if found == nil {
		return absent(noDiscovery)
	}
	switch status := found.Status(); {
	case status.BaseURL == "":
		return absent(noDiscovery)
	case !status.IsOwnDiscovery():
		return absent(hostedDiscovery)
	}
	return keeper.askOwn(ctx, ownDiscoveryName, found.RecentLog)
}

// askOwn asks one of the household's own services for its recent log, within NodeAnswerWithin as a
// node is; why it gave none is said with no address.
func (keeper *Keeper) askOwn(
	ctx context.Context, name string, ask func(context.Context) (nodeproto.RecentLog, error),
) []gatheredComponent {
	asking, done := keeper.answerWithin(ctx)
	defer done()
	log, err := ask(asking)
	if err != nil {
		return []gatheredComponent{{Name: name, Absent: ownAbsence(asking, err)}}
	}
	if log.EarlierUnread > 0 || log.EarlierFailure != "" {
		keeper.parts.Logger.WarnContext(ctx, "a household service's recent log files did not all read for a report",
			slogx.EventKey, "problemReportEarlierUnread", "component", name, "unreadLines", log.EarlierUnread,
			"err", log.EarlierFailure)
	}
	return answered(gatheredComponent{Name: name}, log, "its")
}

// ownAbsence is why a household's own service gave no log, said with no address: a dial's and a
// lookup's error name the host and the address tried, and an HTTP client's the URL, which a report
// keeps in neither form. The secret the relay is asked by never reaches an error (ownrelay.RecentLog).
func ownAbsence(asking context.Context, err error) string {
	if errors.Is(context.Cause(asking), errNoAnswerInTime) {
		return fmt.Sprintf("no answer within %s", NodeAnswerWithin)
	}
	switch {
	case errors.Is(err, ownrelay.ErrNoRelay):
		return noOwnRelay
	case errors.Is(err, discovery.ErrNotEnrolled):
		return noDiscovery
	case errors.Is(err, discovery.ErrNotOwnDiscovery):
		return hostedDiscovery
	}
	return "no recent log: " + withoutAddress(err)
}

// withoutAddress is err's words without a host, an address or a URL in them.
func withoutAddress(err error) string {
	var (
		lookup      *net.DNSError
		reaching    *net.OpError
		request     *url.Error
		certificate *tls.CertificateVerificationError
		unknown     x509.UnknownAuthorityError
		hostname    x509.HostnameError
	)
	switch {
	case errors.As(err, &lookup):
		return "its name does not resolve"
	case errors.As(err, &certificate), errors.As(err, &unknown), errors.As(err, &hostname):
		return "its certificate is not accepted"
	case errors.As(err, &reaching):
		if reaching.Err == nil {
			return "it cannot be reached (" + reaching.Op + ")"
		}
		return "it cannot be reached (" + reaching.Op + "): " + withoutAddress(reaching.Err)
	case errors.As(err, &request):
		return withoutAddress(request.Err)
	}
	words := urlPattern.ReplaceAllString(err.Error(), "[a URL]")
	words = ipv4Pattern.ReplaceAllString(words, "[an address]")
	return strings.TrimSpace(addressesIn(words))
}

// addressesIn is words with each IPv6 address in it replaced, as the scrubber finds them.
func addressesIn(words string) string {
	return ipv6Pattern.ReplaceAllStringFunc(words, func(match string) string {
		if strings.Contains(match, "::") || strings.Count(match, ":") == 7 {
			return "[an address]"
		}
		return match
	})
}
