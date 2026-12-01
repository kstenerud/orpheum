// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"bytes"
	"fmt"
	"io/fs"
	"net/http"
	"path"
	"strings"
	"time"

	"golang.org/x/crypto/ssh"

	"github.com/kstenerud/orpheum/discovery/single"
	"github.com/kstenerud/orpheum/discovery/trust"
	"github.com/kstenerud/orpheum/internal/core/api"
	"github.com/kstenerud/orpheum/internal/core/webclient"
)

// The paths every discovery this binary runs serves its two APIs at, on its one origin: the core API
// and the client API, a household's own and the development one alike.
const (
	discoveryCoreAPI   = "/core/v1"
	discoveryClientAPI = "/client/v1"
)

// discoveryMux serves discovery on one origin: its signed files under /.well-known/, the core API,
// the client API, and page at every other path.
func discoveryMux(discovery *single.Discovery, page http.Handler) *http.ServeMux {
	mux := http.NewServeMux()
	mux.Handle(trust.WellKnownPrefix, discovery.WellKnownHandler())
	mux.Handle(discoveryCoreAPI+"/", http.StripPrefix(discoveryCoreAPI, discovery.Handler()))
	mux.Handle(discoveryClientAPI+"/", http.StripPrefix(discoveryClientAPI, discovery.ClientHandler()))
	mux.Handle("/", page)
	return mux
}

// signedBy is the payload made signed by signer in namespace.
func signedBy(signer ssh.Signer, namespace string, made func() ([]byte, error)) (trust.Signed, error) {
	payload, err := made()
	if err != nil {
		return trust.Signed{}, err
	}
	signature, err := trust.Sign(signer, namespace, payload)
	if err != nil {
		return trust.Signed{}, err
	}
	return trust.Signed{Payload: string(payload), Signature: signature}, nil
}

// loaderMetas are what a discovery's page tells its loader (D308): its client API, the pattern of
// its client origins, the loader's own origin, and whether it has realms.
type loaderMetas struct {
	clientAPI, clientOrigins, loaderOrigin string
	hasRealms                              bool
}

// pageNaming serves the client's files, its page naming what the loader reads in its meta elements
// (webrtc-transport.md W4c; D308), as a discovery serves it.
func pageNaming(files fs.FS, metas loaderMetas) (http.Handler, error) {
	index, err := fs.ReadFile(files, "index.html")
	if err != nil {
		return nil, fmt.Errorf("read the client's index.html: %w", err)
	}
	meta := `<head><meta name="orpheum-discovery-client-api" content="` + metas.clientAPI + `">` +
		`<meta name="orpheum-client-origins" content="` + metas.clientOrigins + `">` +
		`<meta name="orpheum-loader-origin" content="` + metas.loaderOrigin + `">`
	if metas.hasRealms {
		// The page offers a realm sign-in only where the discovery has realms (D297 §1).
		meta += `<meta name="orpheum-discovery-realms" content="true">`
	}
	index = bytes.Replace(index, []byte("<head>"), []byte(meta), 1)
	served := webclient.Handler(files, api.Prefix)
	return http.HandlerFunc(func(writer http.ResponseWriter, request *http.Request) {
		name := strings.TrimPrefix(path.Clean(request.URL.Path), "/")
		info, statErr := fs.Stat(files, name)
		isScreen := name == "" || name == "index.html" || statErr != nil && path.Ext(name) == ""
		if !isScreen || statErr == nil && info.IsDir() && name != "" {
			served.ServeHTTP(writer, request)
			return
		}
		writer.Header().Set("Cache-Control", "no-cache")
		writer.Header().Set("Content-Type", "text/html; charset=utf-8")
		http.ServeContent(writer, request, "index.html", time.Time{}, bytes.NewReader(index))
	}), nil
}
