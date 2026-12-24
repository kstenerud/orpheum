// SPDX-License-Identifier: AGPL-3.0-or-later

package api

import (
	"context"
	"errors"
	"net/http"

	"github.com/danielgtaylor/huma/v2"

	"github.com/kstenerud/orpheum/internal/core/secrets"
)

// SecretBody is what may be shown about a secret: never its value (D194 §5).
type SecretBody struct {
	Name         string `json:"name"`
	Description  string `json:"description"`
	IsSet        bool   `json:"isSet"`
	LastChars    string `doc:"An API key's last characters, secretLastCharsShown of them" json:"lastChars,omitempty"`
	SetByUserID  *int64 `json:"setByUserId,omitempty"`
	SetAtMs      int64  `json:"setAtMs,omitempty"`
	NeedsReentry bool   `doc:"Sealed under a key this server no longer has" json:"needsReentry"`
	// IsMadeByServer is a secret the server makes and keeps for itself: shown, never set or removed
	// by a person (D836 §1).
	IsMadeByServer bool `json:"isMadeByServer"`
	// IsInUse is whether this server uses the secret as it runs now: the DNS provider token only
	// while HTTPS has a public name (D836 §1).
	IsInUse bool `json:"isInUse"`
}

// SecretsOutput lists the secrets, and each outside provider's state, which Settings shows beside
// its key (D836 §1).
type SecretsOutput struct {
	Body struct {
		Secrets   []SecretBody   `json:"secrets"`
		Providers []ProviderBody `json:"providers"`
	}
}

// SecretNameInput names one secret.
type SecretNameInput struct {
	AuthorizationHeader
	Name string `path:"name"`
}

// PutSecretInput sets one secret. The value is write-only: no response ever carries it back.
type PutSecretInput struct {
	AuthorizationHeader
	Name string `path:"name"`
	Body struct {
		Value string `json:"value" minLength:"1" writeOnly:"true"`
	}
}

func (server *Server) registerSecrets() {
	tags := []string{tagSettings}
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "listSecrets", Method: http.MethodGet, Path: "/secrets",
		Summary: "Which secrets are set, never their values, and each provider's state", Tags: tags,
		Extensions: callableBy(capabilityAdmin),
	}, server.listSecrets)
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "setSecret", Method: http.MethodPut, Path: "/secrets/{name}",
		DefaultStatus: http.StatusNoContent, Summary: "Set a secret; write-only", Tags: tags,
		Extensions: callableBy(capabilityAdmin),
	}, server.setSecret)
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "removeSecret", Method: http.MethodDelete, Path: "/secrets/{name}",
		DefaultStatus: http.StatusNoContent, Summary: "Clear a secret", Tags: tags,
		Extensions: callableBy(capabilityAdmin),
	}, server.removeSecret)
}

func (server *Server) secretsListed(ctx context.Context, dependencies *Dependencies) (*SecretsOutput, error) {
	statuses, err := dependencies.Secrets.Statuses(ctx)
	if err != nil {
		return nil, server.logInternalError(ctx, "list secrets", err)
	}
	output := &SecretsOutput{}
	output.Body.Secrets = make([]SecretBody, 0, len(statuses))
	for _, status := range statuses {
		output.Body.Secrets = append(output.Body.Secrets, secretBody(status, dependencies.System.PublicName != ""))
	}
	nodeName := server.nodeNamer(ctx, dependencies)
	output.Body.Providers = make([]ProviderBody, 0, len(dependencies.Providers))
	for _, provider := range dependencies.Providers {
		output.Body.Providers = append(output.Body.Providers, providerBody(provider.State(ctx), nodeName))
	}
	return output, nil
}

// secretBody is what GET /secrets shows of one secret. One the server makes says only whether it
// is set: it makes it again at its next start, so it is never one to enter again. The DNS provider
// token is in use only while HTTPS has a public name, whose certificate it obtains.
func secretBody(status secrets.Status, hasPublicName bool) SecretBody {
	definition, _ := secrets.Lookup(status.Name)
	body := SecretBody{
		Name: saidValue(string(status.Name)), Description: definition.Description, IsSet: status.IsSet,
		IsMadeByServer: definition.IsMadeByServer,
		IsInUse:        status.Name != secrets.DNSProviderToken || hasPublicName,
	}
	if !definition.IsMadeByServer {
		body.LastChars, body.SetByUserID, body.SetAtMs = status.LastChars, status.SetByUserID, status.SetAt
		body.NeedsReentry = status.NeedsReentry
	}
	return body
}

// refuseMadeByServer refuses a person's change to a secret the server makes and keeps for itself:
// it is shown, but it is no secret a person has.
func refuseMadeByServer(name secrets.Name) error {
	if definition, known := secrets.Lookup(name); known && definition.IsMadeByServer {
		return newError(http.StatusNotFound, CodeNotFound, "no such secret: the server makes and keeps it itself")
	}
	return nil
}

// secretError maps the secrets package's refusals to API errors.
func (server *Server) secretError(ctx context.Context, action string, err error) error {
	switch {
	case err == nil:
		return nil
	case errors.Is(err, secrets.ErrUnknownSecret):
		return newError(http.StatusNotFound, CodeNotFound, "no such secret")
	}
	return server.logInternalError(ctx, action, err)
}

// listSecrets answers GET /secrets: which secrets are set; never their values.
func (server *Server) listSecrets(ctx context.Context, input *AuthorizationHeader) (*SecretsOutput, error) {
	dependencies, _, err := server.requireAdmin(ctx, input.Authorization)
	if err != nil {
		return nil, err
	}
	return server.secretsListed(ctx, dependencies)
}

// setSecret answers PUT /secrets/{name}: set a secret; write-only.
func (server *Server) setSecret(ctx context.Context, input *PutSecretInput) (*struct{}, error) {
	value := secrets.NewValue(input.Body.Value)
	dependencies, principal, err := server.requireAdmin(ctx, input.Authorization)
	if err != nil {
		return nil, err
	}
	if refusal := refuseMadeByServer(secrets.Name(keptValue(input.Name))); refusal != nil {
		return nil, refusal
	}
	err = dependencies.Secrets.Set(ctx, secrets.Name(keptValue(input.Name)), value, &principal.UserID)
	return &struct{}{}, server.secretError(ctx, "set a secret", err)
}

// removeSecret answers DELETE /secrets/{name}: clear a secret.
func (server *Server) removeSecret(ctx context.Context, input *SecretNameInput) (*struct{}, error) {
	dependencies, _, err := server.requireAdmin(ctx, input.Authorization)
	if err != nil {
		return nil, err
	}
	if refusal := refuseMadeByServer(secrets.Name(keptValue(input.Name))); refusal != nil {
		return nil, refusal
	}
	err = dependencies.Secrets.Clear(ctx, secrets.Name(keptValue(input.Name)))
	return &struct{}{}, server.secretError(ctx, "clear a secret", err)
}
