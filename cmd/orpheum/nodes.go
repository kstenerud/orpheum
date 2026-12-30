// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"os"
	"path/filepath"

	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
	"github.com/kstenerud/orpheum/internal/platform/unixsocket"
	"github.com/kstenerud/orpheum/pkg/atomics"
	"github.com/kstenerud/orpheum/pkg/guard"
)

// localPairingCodeMode keeps the local pairing code from every other user, as the socket's key is
// (D331 §1): whoever reads it can already present the key.
const localPairingCodeMode = 0o600

// localPairingCodeKeeper writes each local pairing code beside the core's socket, where a node on this
// machine reads it (nodeproto.LocalPairingCodeSuffix), so that node enrols with no admin's step (D894 §1).
func localPairingCodeKeeper(socketPath string) func(code string) error {
	path := socketPath + nodeproto.LocalPairingCodeSuffix
	return func(code string) error {
		directory, err := os.OpenRoot(filepath.Dir(path)) //nolint:forbidigo // the socket's own folder
		if err != nil {
			return fmt.Errorf("open the core's run directory for its local pairing code: %w", err)
		}
		defer func() { _ = directory.Close() }() //nolint:errcheck // the write synced what it wrote
		return atomics.WriteFile(directory, filepath.Base(path), []byte(code), localPairingCodeMode)
	}
}

// runNodeChannel serves the node channel on the core's socket, which each node dials; the returned
// stop ends it. The core starts no node: each is a service of its own (D233 §2, D235 §4).
func runNodeChannel(
	ctx context.Context, config Config, opened openedServices, logger *slog.Logger,
) (stop func() error, err error) {
	service := opened.core.NodeChannel
	listener, err := unixsocket.Listen(config.Instance.RunDir, coreSocketName)
	if err != nil {
		return nil, err
	}
	handler, err := keepSocketKey(ctx, listener.Addr().String(), service.Handler(), logger)
	if err != nil {
		return nil, errors.Join(err, listener.Close())
	}
	if err := service.KeepLocalPairingCode(localPairingCodeKeeper(listener.Addr().String())); err != nil {
		return nil, errors.Join(err, listener.Close())
	}
	server := guard.HTTPServer(logger, "nodeChannel", guard.PathAsSent,
		&http.Server{Handler: handler, ReadHeaderTimeout: config.readHeaderTimeout()}, nil)
	var running guard.Group
	running.Go(ctx, logger, "nodeChannelServe", func() {
		if serveErr := server.Serve(listener); !errors.Is(serveErr, http.ErrServerClosed) {
			logger.ErrorContext(ctx, "the node channel stopped", slogx.EventKey, "nodeChannelStopped", "err", serveErr)
		}
	})
	return func() error {
		shutdownContext, cancel := context.WithTimeout(context.WithoutCancel(ctx), config.shutdownGrace())
		defer cancel()
		err := server.Shutdown(shutdownContext)
		if errors.Is(err, context.DeadlineExceeded) {
			err = server.Close() // a report stream that did not end in time
		}
		running.Wait()
		return err
	}, nil
}
