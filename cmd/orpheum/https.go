// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"context"
	"crypto/tls"
	"errors"
	"fmt"
	"log/slog"
	"net"
	"net/http"
	"sync"
	"time"

	"github.com/kstenerud/orpheum/internal/core/api"
	"github.com/kstenerud/orpheum/internal/core/certificate"
	"github.com/kstenerud/orpheum/internal/core/identity"
	"github.com/kstenerud/orpheum/internal/core/providers/cloudflare"
	"github.com/kstenerud/orpheum/internal/core/rtcapi"
	"github.com/kstenerud/orpheum/internal/core/secrets"
	"github.com/kstenerud/orpheum/internal/core/settings"
	"github.com/kstenerud/orpheum/internal/platform/clock"
	"github.com/kstenerud/orpheum/internal/platform/pacing"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
	"github.com/kstenerud/orpheum/pkg/guard"
)

// propagationWaitOf is how long a DNS-01 challenge's record is given to reach the name's servers:
// certificateDnsWaitSeconds as reader holds it, read at each challenge; nil, no wait, for a wiring
// that waits for none, a test's fake DNS (D243 §6).
func propagationWaitOf(
	waitsForDNS bool, reader settings.DurationReader, logger *slog.Logger,
) func(ctx context.Context) time.Duration {
	if !waitsForDNS {
		return nil
	}
	return func(ctx context.Context) time.Duration {
		return settings.DurationOrStarting(ctx, reader, settings.CertificateDNSWaitSeconds, logger)
	}
}

// openCertificates makes the certificates HTTPS serves: the server's public name's, through
// Cloudflare, for a server with an https.domain (D243 §6); the discovery's is made once the
// discovery names the core (openReachedFromOutside).
func openCertificates(
	config Config, opened openedServices, outside wiring, logger *slog.Logger,
) (openedServices, error) {
	parts := certificate.Parts{
		Contact: config.HTTPS.Contact, DirectoryURL: config.HTTPS.ACMEDirectory,
		HTTP: opened.outboundClient, Files: opened.directories, Queue: opened.queue,
		Clock: clock.System{}, Settings: opened.settings, Logger: logger,
		KeyChangedAt: keyChangedAt(opened.directories, logger),
	}
	parts.PropagationWait = propagationWaitOf(outside.waitsForDNS, opened.settings, logger)
	served := &servedCertificates{discoveryParts: parts}
	opened.certificates = served
	if !config.HTTPS.isOn() {
		return opened, nil
	}
	own := parts
	own.Domain = config.HTTPS.Domain
	own.DNS = certificate.CloudflareDNS(
		cloudflare.New(opened.outboundClient, outside.cloudflareBaseURL, opened.secrets))
	service, err := certificate.New(own)
	if err != nil {
		return opened, err
	}
	served.own = service
	renewWhenTokenSet(opened.secrets, service, logger)
	return opened, nil
}

// renewWhenTokenSet has an admin's setting of the DNS provider's token ask for the certificate at
// once, by the renewal the sweep asks for, rather than at the sweep's next daily look: the renewal
// queued at start, before any token, failed for want of one and was not tried again, so staging
// served no certificate until the core restarted (2026-10-06). A person's action tries again what
// failed before it (D248). Clearing the token asks for nothing.
func renewWhenTokenSet(secretStore *secrets.Store, certificates *certificate.Service, logger *slog.Logger) {
	secretStore.OnChange(func(ctx context.Context, name secrets.Name) {
		if name != secrets.DNSProviderToken {
			return
		}
		if _, err := secretStore.Open(ctx, name); errors.Is(err, secrets.ErrNotSet) {
			return
		}
		if _, err := certificates.QueueRenewal(ctx); err != nil {
			logger.ErrorContext(ctx,
				"the DNS provider's token was set, but the certificate's renewal could not be queued",
				slogx.EventKey, "certificateRenewalQueueFailed", "err", err)
		}
	})
}

// listenForMedia listens on address for the core's clients, its connections sending with BBR, as
// the films they carry should on a lossy link (D263 §3); a kernel without it is said so once, and its
// default kept. The host loads tcp_bbr (deploy/staging/README.md).
func listenForMedia(ctx context.Context, address string, logger *slog.Logger) (net.Listener, error) {
	listener, err := pacing.ListenConfig(func(refused error) {
		logger.WarnContext(ctx, "films are sent with the kernel's default congestion control, not BBR; "+
			"load the tcp_bbr module on the host, if its kernel has one", slogx.EventKey, "bbrRefused",
			"address", address, "err", refused)
	}).Listen(ctx, "tcp", address)
	if err != nil {
		return nil, fmt.Errorf("listen on %s: %w", address, err)
	}
	return listener, nil
}

// listenForClients listens where the server's plain HTTP is served: its own address, and the port
// only the server's own machine reaches beside it when the config names one (D334 §4), one listener.
func listenForClients(ctx context.Context, server ServerConfig, logger *slog.Logger) (net.Listener, error) {
	listener, err := listenForMedia(ctx, server.Listen, logger)
	if err != nil || server.ThisMachineListen == "" {
		return listener, err
	}
	thisMachine, err := listenForMedia(ctx, server.ThisMachineListen, logger)
	if err != nil {
		return nil, errors.Join(err, listener.Close())
	}
	return joinListeners(ctx, logger, listener, thisMachine), nil
}

// listenForHTTPS listens where HTTPS is served: https.listen, and the port meant for the internet alone
// beside it when the config names one (D593 §1), one listener, as listenForClients joins this machine's.
func listenForHTTPS(ctx context.Context, https HTTPSConfig, logger *slog.Logger) (net.Listener, error) {
	listener, err := listenForMedia(ctx, https.Listen, logger)
	if err != nil {
		return nil, fmt.Errorf("listen for HTTPS on %s: %w", https.Listen, err)
	}
	if https.AwayListen == "" {
		return listener, nil
	}
	away, err := listenForMedia(ctx, https.AwayListen, logger)
	if err != nil {
		return nil, errors.Join(fmt.Errorf("listen for HTTPS from away on %s: %w", https.AwayListen, err),
			listener.Close())
	}
	return joinListeners(ctx, logger, listener, away), nil
}

// listenAndServeHTTPS serves handler over HTTPS on https.listen, as serveHTTPS says: at once for a
// server with a public name, and for one without, once its discovery's certificate can be served
// (D273); nothing before. It returns what stops it.
func listenAndServeHTTPS(
	ctx context.Context, config Config, opened openedServices, handler http.Handler, logger *slog.Logger,
) (func() error, error) {
	served := opened.certificates
	listen := func() (func() error, error) {
		listener, err := listenForHTTPS(ctx, config.HTTPS, logger)
		if err != nil {
			return nil, err
		}
		return serveHTTPS(ctx, config, listener, served, handler, logger), nil
	}
	if served.own != nil {
		return listen()
	}
	door := &lateDoor{}
	served.whenServable(func() {
		if err := door.open(listen); err != nil {
			logger.ErrorContext(ctx, "HTTPS could not start for the discovery's names",
				slogx.EventKey, "httpsStartFailed", "err", err)
		}
	})
	return door.shut, nil
}

// lateDoor is a front door opened once something can be served through it, if it has not been
// closed first.
type lateDoor struct {
	mutex    sync.Mutex
	stop     func() error
	isClosed bool
}

// open opens the door with listen, once, unless it is closed.
func (door *lateDoor) open(listen func() (func() error, error)) error {
	door.mutex.Lock()
	defer door.mutex.Unlock()
	if door.isClosed || door.stop != nil {
		return nil
	}
	stop, err := listen()
	if err != nil {
		return err
	}
	door.stop = stop
	return nil
}

// shut closes the door, stopping what open started.
func (door *lateDoor) shut() error {
	door.mutex.Lock()
	defer door.mutex.Unlock()
	door.isClosed = true
	if door.stop == nil {
		return nil
	}
	return door.stop()
}

// certificateSource is what serves a browser the certificate for the name it asks for.
type certificateSource interface {
	GetCertificate(hello *tls.ClientHelloInfo) (*tls.Certificate, error)
}

// serveHTTPS serves handler over HTTPS on listener with the certificate service's certificate, a
// renewed one served as soon as it is kept, until the returned function stops it.
func serveHTTPS(
	ctx context.Context, config Config, listener net.Listener, certificates certificateSource,
	handler http.Handler, logger *slog.Logger,
) func() error {
	server := guard.HTTPServer(logger, "https", rtcapi.LoggedPath, withFrontDoorErrorLog(&http.Server{
		Handler: handler, ReadHeaderTimeout: config.readHeaderTimeout(), ConnContext: pacing.ConnContext,
		TLSConfig: &tls.Config{MinVersion: tls.VersionTLS12, GetCertificate: certificates.GetCertificate},
	}, logger), api.AnswerPanicked)
	done := make(chan struct{})
	guard.Go(ctx, logger, "httpsServe", func() {
		defer close(done)
		if serveErr := server.ServeTLS(listener, "", ""); !errors.Is(serveErr, http.ErrServerClosed) {
			logger.ErrorContext(ctx, "the HTTPS server stopped", slogx.EventKey, "httpsServerStopped", "err", serveErr)
		}
	})
	logger.InfoContext(ctx, "serving HTTPS",
		slogx.EventKey, "httpsServing", "domain", config.HTTPS.Domain, "address", listener.Addr().String())
	return func() error {
		shutdownContext, cancel := context.WithTimeout(context.WithoutCancel(ctx), config.shutdownGrace())
		defer cancel()
		err := server.Shutdown(shutdownContext)
		<-done
		return err
	}
}

// certificateExpiry is the Network page's view of the certificates: nil for a server with no public
// name, never a nil service in a non-nil interface.
func certificateExpiry(certificates *servedCertificates) api.CertificateExpiry {
	if certificates.own == nil {
		return nil
	}
	return certificates
}

// keyChangedAt reads when the server's identity key last changed, for its certificates to be renewed
// after it (D618 §2); a chain that cannot be read is logged and counts as no change.
func keyChangedAt(files identity.Files, logger *slog.Logger) func() time.Time {
	return func() time.Time {
		at, err := identity.KeyChangedAt(files)
		if err != nil {
			logger.Error("when the server's key last changed could not be read",
				slogx.EventKey, "identityRekeysReadFailed", "err", err)
		}
		return at
	}
}
