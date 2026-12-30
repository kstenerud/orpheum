// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"context"
	"crypto/tls"
	"errors"
	"fmt"
	"io/fs"
	"log/slog"
	"net"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"time"

	"golang.org/x/crypto/acme"

	"github.com/kstenerud/orpheum/discovery/single"
	"github.com/kstenerud/orpheum/internal/core/certificate"
	"github.com/kstenerud/orpheum/internal/core/instancedir"
	"github.com/kstenerud/orpheum/internal/platform/clock"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
	"github.com/kstenerud/orpheum/pkg/guard"
)

// discoveryCertificateLook is how often a household's own discovery looks whether its certificate
// is due, and how soon one not obtained is tried again: an hour, so a failure costs the CA one try
// an hour, within Let's Encrypt's five failed validations an hour for a name.
const discoveryCertificateLook = time.Hour

// discoveryACMETimeout bounds each ACME request to the CA.
const discoveryACMETimeout = 30 * time.Second

// discoveryServing is what serving a household's own discovery needs beyond its config: the clock
// its certificate's renewal runs by, and the client its ACME requests go through.
type discoveryServing struct {
	clock  clock.Clock
	http   *http.Client
	logger *slog.Logger
}

// serveOwnDiscovery serves handler on listener until ctx ends, with the certificate config names:
// by ACME TLS-ALPN-01 on listener itself, obtained at the first start and renewed while it runs; the
// files given, read at start; or none, plain HTTP behind a proxy (D603).
func serveOwnDiscovery(
	ctx context.Context, config discoveryConfig, listener net.Listener, handler http.Handler, serving discoveryServing,
) error {
	server := guard.HTTPServer(serving.logger, "ownDiscovery", guard.PathAsSent, &http.Server{
		Handler: handler, ReadHeaderTimeout: 10 * time.Second,
		TLSConfig: &tls.Config{MinVersion: tls.VersionTLS12},
		ErrorLog:  slog.NewLogLogger(serving.logger.Handler(), slog.LevelDebug),
	}, nil)
	stop := guard.AfterContext(ctx, serving.logger, "ownDiscoveryClose", func() {
		_ = server.Close() //nolint:errcheck // stopping
	})
	defer stop()
	var err error
	switch config.certificate {
	case certificateACME:
		var service *certificate.Service
		if service, err = discoveryACME(config, serving); err != nil {
			return err
		}
		server.TLSConfig.GetCertificate = service.GetCertificate
		server.TLSConfig.NextProtos = []string{acme.ALPNProto}
		guard.Go(ctx, serving.logger, "discoveryCertificate", func() {
			guard.Loop(ctx, serving.logger, clock.System{}, "discoveryCertificate", func(ctx context.Context) {
				keepCertificateRenewed(ctx, service, serving)
			})
		})
		err = server.ServeTLS(listener, "", "")
	case certificateFiles:
		err = server.ServeTLS(listener, config.certificateFile, config.keyFile)
	default:
		err = server.Serve(listener)
	}
	if errors.Is(err, http.ErrServerClosed) {
		return nil
	}
	return err
}

// discoveryACME is the certificate service for the issuer's name, proven by TLS-ALPN-01, its account
// key and certificate kept in state_dir, readable by its owner alone.
func discoveryACME(config discoveryConfig, serving discoveryServing) (*certificate.Service, error) {
	issuer, err := url.Parse(config.issuer)
	if err != nil {
		return nil, fmt.Errorf("issuer: %w", err)
	}
	service, err := certificate.New(certificate.Parts{
		Domain: issuer.Hostname(), Contact: config.acmeEmail, DirectoryURL: config.acmeDirectory,
		HTTP: serving.http, TLSALPN: true, Files: stateFiles{dir: config.stateDir}, Clock: serving.clock,
		Logger: serving.logger,
	})
	if err != nil {
		return nil, fmt.Errorf("the discovery's certificate: %w", err)
	}
	return service, nil
}

// keepCertificateRenewed obtains the certificate when there is none or it is due, at once and then
// every discoveryCertificateLook, until ctx ends: a renewed one is served from the next handshake,
// with no restart.
func keepCertificateRenewed(ctx context.Context, service *certificate.Service, serving discoveryServing) {
	for {
		if service.IsDue(ctx) {
			if err := service.Obtain(ctx); err != nil {
				serving.logger.WarnContext(ctx,
					"discovery: the certificate was not obtained; tried again within the hour",
					slogx.EventKey, "ownDiscoveryCertificateFailed",
					"err", err)
			}
		}
		timer := serving.clock.NewTimer(discoveryCertificateLook)
		select {
		case <-ctx.Done():
			timer.Stop()
			return
		case <-timer.C():
		}
	}
}

// stateFiles keeps the discovery's certificate, its key and the ACME account's key in state_dir, as
// certificate.Files, each written whole and readable by its owner alone.
type stateFiles struct{ dir string }

func (files stateFiles) ReadPersistentFile(name string) ([]byte, error) {
	contents, err := os.ReadFile(filepath.Join(files.dir, name)) //nolint:gosec // the operator's state
	if errors.Is(err, fs.ErrNotExist) {
		return nil, instancedir.ErrNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("read the discovery's %s: %w", name, err)
	}
	return contents, nil
}

func (files stateFiles) WritePersistentFile(name string, contents []byte) error {
	if err := single.WriteWhole(filepath.Join(files.dir, name), contents); err != nil {
		return fmt.Errorf("write the discovery's %s: %w", name, err)
	}
	return nil
}
