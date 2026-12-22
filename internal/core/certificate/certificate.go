// SPDX-License-Identifier: AGPL-3.0-or-later

package certificate

import (
	"context"
	"crypto"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/tls"
	"crypto/x509"
	"encoding/pem"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"slices"
	"strings"
	"sync/atomic"
	"time"

	"golang.org/x/crypto/acme"

	"github.com/kstenerud/orpheum/internal/core/instancedir"
	"github.com/kstenerud/orpheum/internal/core/jobs"
	"github.com/kstenerud/orpheum/internal/core/providers/cloudflare"
	"github.com/kstenerud/orpheum/internal/core/settings"
	"github.com/kstenerud/orpheum/internal/platform/clock"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
)

// LetsEncrypt is Let's Encrypt's ACME directory, where the certificate comes from.
const LetsEncrypt = "https://acme-v02.api.letsencrypt.org/directory"

// The files the certificate is kept in, in the instance's persistent directory, after the service's
// Parts.FilePrefix: the certificate is costly to lose, since a CA limits how often it issues one for
// a name, and is backed up. One ACME account serves every certificate the core holds.
const (
	certificateFile = "tls-certificate.pem"
	keyFile         = "tls-key.pem"
	accountKeyFile  = "acme-account-key.pem"
)

// DiscoveryFilePrefix keeps the certificate of the core's names under its discovery apart from the
// owner's own name's.
const DiscoveryFilePrefix = "discovery-"

// PrivateFileNames are the files holding the certificates' private keys and the ACME account's key,
// in the persistent directory: whoever holds them can serve the core's names and renew them as the
// core, so a scheduled backup leaves them out, as it does secret.key (D289 §2; the second audit's
// T1). Without them, the core is issued a new certificate at its next start.
func PrivateFileNames() []string {
	return []string{keyFile, DiscoveryFilePrefix + keyFile, accountKeyFile}
}

// wildcardPrefix begins a name that stands for every name one label under it (RFC 6125 §6.4.3).
const wildcardPrefix = "*."

// ErrNoCertificate is a server with no certificate yet.
var ErrNoCertificate = errors.New("the server has no certificate for its name yet")

// errNoChallenge is a handshake asking for a TLS-ALPN-01 challenge's certificate when none is
// being answered for the name it names.
var errNoChallenge = errors.New("no ACME challenge is being answered for this name")

// The challenges a name is proven by: a TXT record, or a certificate the listener serves (RFC 8737).
const (
	challengeDNS     = "dns-01"
	challengeTLSALPN = "tls-alpn-01"
)

// DNS sets a DNS-01 challenge's TXT record, and returns what removes it again: Cloudflare, through
// CloudflareDNS (D243 §6), or the discovery the core is enrolled with (D273).
type DNS interface {
	SetTXT(ctx context.Context, name, value string) (remove func(context.Context) error, err error)
}

// AccountReporter is a DNS that wants the ACME account before an order, to name it in the zone's CAA:
// the discovery, which holds a core's names (the discovery protocol's §2.7; RFC 8657).
type AccountReporter interface {
	ReportACMEAccount(ctx context.Context, accountURI string) error
}

// CloudflareDNS is Cloudflare as the challenge's DNS.
func CloudflareDNS(client *cloudflare.Client) DNS {
	return cloudflareDNS{client: client}
}

type cloudflareDNS struct {
	client *cloudflare.Client
}

// SetTXT sets the record through Cloudflare, and returns what removes it.
func (dns cloudflareDNS) SetTXT(ctx context.Context, name, value string) (func(context.Context) error, error) {
	record, err := dns.client.SetTXT(ctx, name, value)
	if err != nil {
		return nil, fmt.Errorf("set the challenge's record through Cloudflare: %w", err)
	}
	return func(ctx context.Context) error { return dns.client.RemoveTXT(ctx, record) }, nil
}

// Files keeps the certificate in the persistent directory: instancedir.Directories.
type Files interface {
	ReadPersistentFile(name string) ([]byte, error)
	WritePersistentFile(name string, contents []byte) error
}

// Queue is where a renewal is asked for: jobs.Queue.
type Queue interface {
	Enqueue(ctx context.Context, request jobs.Request) (bool, error)
}

// Parts are what the service is built from.
type Parts struct {
	// Domain is the name the certificate is for: media.example.com (D243 §6), or a wildcard
	// such as *.k7xq2.<zone>, every name one label under it (D273). Contact is the ACME account's
	// e-mail address, empty for none.
	Domain, Contact string
	// FilePrefix comes before the names of the files the certificate and its key are kept in, so
	// two certificates are kept apart: empty for the owner's own name's.
	FilePrefix string
	// DirectoryURL is the ACME directory: LetsEncrypt, or a test's fake.
	DirectoryURL string
	// HTTP is the client every ACME request goes through, from internal/platform/outbound.
	HTTP *http.Client
	DNS  DNS
	// TLSALPN proves the name by TLS-ALPN-01 rather than DNS-01: the listener this service hands
	// its certificates to, reached at the name on port 443, serves the challenge's own certificate
	// (RFC 8737), and DNS is nil. A household's own discovery proves its name so (D603).
	TLSALPN bool
	Files   Files
	Queue   Queue
	Clock   clock.Clock
	// PropagationWait is how long the TXT record is given to reach the name's servers before the
	// CA is asked to look: certificateDnsWaitSeconds, Cloudflare's own servers answering within
	// seconds; nil waits none, as a test's.
	PropagationWait func(ctx context.Context) time.Duration
	// Settings are the server's settings, read for how early a certificate is renewed; nil uses the
	// starting value.
	Settings settings.DurationReader
	Logger   *slog.Logger
	// KeyChangedAt is when the server's identity key last changed (identity.KeyChangedAt): a
	// certificate issued before it is due, and an ACME account made before it is made again, since a
	// copied key means its directory was copied with them (D618 §2). Nil, or the zero time, is never.
	KeyChangedAt func() time.Time
}

// Service obtains the server's certificate by ACME DNS-01 and renews it, and hands the HTTPS
// listener the current one (D243 §6).
type Service struct {
	parts Parts
	// current is the certificate served now, nil before the first is obtained.
	current atomic.Pointer[tls.Certificate]
	// challenge is the TLS-ALPN-01 challenge's certificate while one is answered, nil otherwise.
	challenge atomic.Pointer[tls.Certificate]
	// made is when current's key was made, in Unix nanoseconds (madeAt); 0 for a key kept from before
	// it was said.
	made atomic.Int64
}

// New returns the service, with the certificate kept from before when there is one and it names
// the domain: one kept for another name, before https.domain changed, is not served, and a new one
// is asked for at once (M4's audit).
func New(parts Parts) (*Service, error) {
	service := &Service{parts: parts}
	certificatePEM, certificateErr := parts.Files.ReadPersistentFile(parts.FilePrefix + certificateFile)
	keyPEM, keyErr := parts.Files.ReadPersistentFile(parts.FilePrefix + keyFile)
	if errors.Is(certificateErr, instancedir.ErrNotFound) || errors.Is(keyErr, instancedir.ErrNotFound) {
		return service, nil
	}
	if err := errors.Join(certificateErr, keyErr); err != nil {
		return nil, fmt.Errorf("read the kept certificate: %w", err)
	}
	pair, err := tls.X509KeyPair(certificatePEM, keyPEM)
	if err != nil {
		parts.Logger.Warn("the kept certificate cannot be read; a new one is obtained",
			slogx.EventKey, "certificateUnreadable", "err", err)
		return service, nil
	}
	if !names(pair.Leaf, parts.Domain) {
		parts.Logger.Warn("the kept certificate is for another name; a new one is obtained",
			slogx.EventKey, "certificateNameChanged",
			"domain", parts.Domain, "names", pair.Leaf.DNSNames)
		return service, nil
	}
	service.current.Store(&pair)
	service.made.Store(madeAt(keyPEM).UnixNano())
	return service, nil
}

// names is whether leaf is a certificate for domain; for a wildcard, a certificate for that
// wildcard.
func names(leaf *x509.Certificate, domain string) bool {
	if leaf == nil {
		return false
	}
	if strings.HasPrefix(domain, wildcardPrefix) {
		return slices.Contains(leaf.DNSNames, domain)
	}
	return leaf.VerifyHostname(domain) == nil
}

// GetCertificate is the certificate the HTTPS listener serves: tls.Config's GetCertificate. A CA's
// handshake for a TLS-ALPN-01 challenge, by its protocol acme-tls/1, is given the challenge's
// certificate instead, and only for the name being proven (RFC 8737 §3).
func (service *Service) GetCertificate(hello *tls.ClientHelloInfo) (*tls.Certificate, error) {
	if hello != nil && slices.Contains(hello.SupportedProtos, acme.ALPNProto) {
		challenge := service.challenge.Load()
		if challenge == nil || challenge.Leaf == nil || !slices.Contains(challenge.Leaf.DNSNames, hello.ServerName) {
			return nil, errNoChallenge
		}
		return challenge, nil
	}
	current := service.current.Load()
	if current == nil {
		return nil, ErrNoCertificate
	}
	return current, nil
}

// ExpiresAt is when the current certificate expires; false when there is none.
func (service *Service) ExpiresAt() (time.Time, bool) {
	current := service.current.Load()
	if current == nil || current.Leaf == nil {
		return time.Time{}, false
	}
	return current.Leaf.NotAfter, true
}

// QueueRenewal asks for the certificate when there is none, or when it expires within
// certificateRenewBeforeDays,
// and says how many it asked for. A sweep calls it.
func (service *Service) QueueRenewal(ctx context.Context) (int, error) {
	if !service.IsDue(ctx) {
		return 0, nil
	}
	if _, err := service.parts.Queue.Enqueue(ctx, jobs.Request{
		Kind: jobs.KindRenewCertificate, ArgsJSON: "{}", Priority: jobs.PriorityBackground,
		Reason: "the server's certificate is missing or expires within a month",
	}); err != nil {
		return 0, fmt.Errorf("queue the certificate's renewal: %w", err)
	}
	return 1, nil
}

// IsDue is whether there is no certificate, or the one there expires within
// certificateRenewBeforeDays: a third of Let's Encrypt's ninety days to start, as it advises, so a
// renewal that fails has a month of daily tries before it matters.
func (service *Service) IsDue(ctx context.Context) bool {
	expiresAt, isAny := service.ExpiresAt()
	var reader settings.DurationReader
	if service.parts.Settings != nil {
		reader = service.parts.Settings
	}
	renewBefore := settings.DurationOrStarting(ctx, reader, settings.CertificateRenewBeforeDays, service.parts.Logger)
	return !isAny || expiresAt.Sub(service.parts.Clock.Now()) <= renewBefore ||
		time.Unix(0, service.made.Load()).Before(service.keyChangedAt())
}

// keyChangedAt is when the server's identity key last changed; the zero time for never.
func (service *Service) keyChangedAt() time.Time {
	if service.parts.KeyChangedAt == nil {
		return time.Time{}
	}
	return service.parts.KeyChangedAt()
}

// Domain is the name the certificate is for.
func (service *Service) Domain() string {
	return service.parts.Domain
}

// HandleRenew obtains a certificate, the renewal's job: a refused token is the admin's to fix, so
// it is a failure that asks no more; anything else is tried again on the job's back-off.
func (service *Service) HandleRenew(ctx context.Context, _ jobs.Job) error {
	err := service.Obtain(ctx)
	if errors.Is(err, cloudflare.ErrTokenRefused) || errors.Is(err, cloudflare.ErrNoZone) {
		return jobs.MarkPermanent(err)
	}
	return err
}

// Obtain obtains a certificate for the domain by ACME DNS-01 and makes it the one served and kept:
// the challenge's TXT record is set through the DNS provider, given time to reach the name's
// servers, answered, and removed again whatever happened (D243 §6).
func (service *Service) Obtain(ctx context.Context) error {
	client, err := service.client(ctx)
	if err != nil {
		return err
	}
	if reportErr := service.reportAccount(ctx, client); reportErr != nil {
		return reportErr
	}
	order, err := client.AuthorizeOrder(ctx, acme.DomainIDs(service.parts.Domain))
	if err != nil {
		return fmt.Errorf("order a certificate for %s: %w", service.parts.Domain, err)
	}
	for _, authorizationURL := range order.AuthzURLs {
		if authorizeErr := service.authorize(ctx, client, authorizationURL); authorizeErr != nil {
			return authorizeErr
		}
	}
	if order, err = client.WaitOrder(ctx, order.URI); err != nil {
		return fmt.Errorf("wait for the order of %s: %w", service.parts.Domain, err)
	}
	// P-384, as Let's Encrypt has recommended since 2026-12-03 (the crypto-agility audit's proposal 9,
	// the owner's go of 2026-12-04). The ACME account's key, accountKey's, is another job and stays.
	certificateKey, err := ecdsa.GenerateKey(elliptic.P384(), rand.Reader)
	if err != nil {
		return fmt.Errorf("make the certificate's key: %w", err)
	}
	request, err := x509.CreateCertificateRequest(rand.Reader,
		&x509.CertificateRequest{DNSNames: []string{service.parts.Domain}}, certificateKey)
	if err != nil {
		return fmt.Errorf("make the certificate request: %w", err)
	}
	chain, _, err := client.CreateOrderCert(ctx, order.FinalizeURL, request, true)
	if err != nil {
		return fmt.Errorf("finalize the certificate of %s: %w", service.parts.Domain, err)
	}
	return service.keep(chain, certificateKey)
}

// reportAccount tells a DNS that wants it the account the order is made under, so the CAA it writes
// lets that account alone be issued for the names (AccountReporter).
func (service *Service) reportAccount(ctx context.Context, client *acme.Client) error {
	reporter, wantsIt := service.parts.DNS.(AccountReporter)
	if !wantsIt {
		return nil
	}
	// Registering, the account new or not, leaves the client keyed by the account's URL (RFC 8555 §7.3).
	if client.KID == "" {
		return errors.New("the CA named no account for the order")
	}
	return reporter.ReportACMEAccount(ctx, string(client.KID))
}

// authorize answers one authorization's challenge: DNS-01, or TLS-ALPN-01 when Parts.TLSALPN says.
func (service *Service) authorize(ctx context.Context, client *acme.Client, authorizationURL string) error {
	authorization, err := client.GetAuthorization(ctx, authorizationURL)
	if err != nil {
		return fmt.Errorf("read an authorization: %w", err)
	}
	if authorization.Status == acme.StatusValid {
		return nil
	}
	kind, answer := challengeDNS, service.setRecord
	if service.parts.TLSALPN {
		kind, answer = challengeTLSALPN, service.serveChallenge
	}
	var challenge *acme.Challenge
	for _, each := range authorization.Challenges {
		if each.Type == kind {
			challenge = each
		}
	}
	if challenge == nil {
		return fmt.Errorf("the CA offers no %s challenge for %s", kind, authorization.Identifier.Value)
	}
	withdraw, err := answer(ctx, client, authorization.Identifier.Value, challenge.Token)
	if err != nil {
		return err
	}
	defer withdraw()
	if _, err = client.Accept(ctx, challenge); err != nil {
		return fmt.Errorf("answer the challenge: %w", err)
	}
	if _, err = client.WaitAuthorization(ctx, authorizationURL); err != nil {
		return fmt.Errorf("wait for the challenge to be checked: %w", err)
	}
	return nil
}

// setRecord sets a DNS-01 challenge's TXT record and gives it time to reach the name's servers, and
// returns what removes it again.
func (service *Service) setRecord(
	ctx context.Context, client *acme.Client, identifier, token string,
) (withdraw func(), err error) {
	value, err := client.DNS01ChallengeRecord(token)
	if err != nil {
		return nil, fmt.Errorf("make the challenge's record: %w", err)
	}
	// A wildcard's authorization names the name under it, as RFC 8555 §7.1.3 says; a CA that names
	// the wildcard itself is read the same way.
	name := "_acme-challenge." + strings.TrimPrefix(identifier, wildcardPrefix)
	remove, err := service.parts.DNS.SetTXT(ctx, name, value)
	if err != nil {
		return nil, err
	}
	withdraw = func() {
		if removeErr := remove(context.WithoutCancel(ctx)); removeErr != nil {
			service.parts.Logger.WarnContext(ctx, "could not remove a challenge's TXT record",
				slogx.EventKey, "challengeRecordRemoveFailed", "err", removeErr)
		}
	}
	if waitErr := service.waitForPropagation(ctx); waitErr != nil {
		withdraw()
		return nil, waitErr
	}
	return withdraw, nil
}

// serveChallenge has GetCertificate serve a TLS-ALPN-01 challenge's certificate for the name to the
// CA's handshake, and returns what stops it.
func (service *Service) serveChallenge(
	_ context.Context, client *acme.Client, identifier, token string,
) (withdraw func(), err error) {
	challenge, err := client.TLSALPN01ChallengeCert(token, identifier)
	if err != nil {
		return nil, fmt.Errorf("make the challenge's certificate: %w", err)
	}
	if challenge.Leaf, err = x509.ParseCertificate(challenge.Certificate[0]); err != nil {
		return nil, fmt.Errorf("read the challenge's certificate: %w", err)
	}
	service.challenge.Store(&challenge)
	return func() { service.challenge.Store(nil) }, nil
}

// waitForPropagation waits PropagationWait, or until ctx ends.
func (service *Service) waitForPropagation(ctx context.Context) error {
	if service.parts.PropagationWait == nil {
		return nil
	}
	wait := service.parts.PropagationWait(ctx)
	if wait <= 0 {
		return nil
	}
	timer := service.parts.Clock.NewTimer(wait)
	defer timer.Stop()
	select {
	case <-timer.C():
		return nil
	case <-ctx.Done():
		return fmt.Errorf("wait for the challenge's record to propagate: %w", ctx.Err())
	}
}

// client is an ACME client with the account's key, made and kept on first use, registered.
func (service *Service) client(ctx context.Context) (*acme.Client, error) {
	key, err := service.accountKey()
	if err != nil {
		return nil, err
	}
	client := &acme.Client{Key: key, DirectoryURL: service.parts.DirectoryURL, HTTPClient: service.parts.HTTP}
	account := &acme.Account{}
	if service.parts.Contact != "" {
		account.Contact = []string{"mailto:" + service.parts.Contact}
	}
	_, err = client.Register(ctx, account, acme.AcceptTOS)
	if err != nil && !errors.Is(err, acme.ErrAccountAlreadyExists) {
		return nil, fmt.Errorf("register with the CA: %w", err)
	}
	return client, nil
}

// madeHeader is a kept key's PEM header that says when it was made (RFC 3339), so a certificate or
// an ACME account made before the server's key changed is made again (D618 §2).
const madeHeader = "Made"

// madeAt is when the key keyPEM holds was made, as its madeHeader says; the zero time for a key kept
// before it was said, older than any change.
func madeAt(keyPEM []byte) time.Time {
	block, _ := pem.Decode(keyPEM)
	if block == nil {
		return time.Time{}
	}
	made, err := time.Parse(time.RFC3339Nano, block.Headers[madeHeader])
	if err != nil {
		return time.Time{}
	}
	return made
}

// keyPEMMadeNow is an EC private key's PEM, saying it was made now.
func (service *Service) keyPEMMadeNow(encoded []byte) []byte {
	return pem.EncodeToMemory(&pem.Block{
		Type: "EC PRIVATE KEY", Bytes: encoded,
		Headers: map[string]string{madeHeader: service.parts.Clock.Now().UTC().Format(time.RFC3339Nano)},
	})
}

// accountKey is the ACME account's key, made and kept the first time, and again once the server's
// identity key changed after it was made: the new key registers a new account, which reportAccount
// then reports for the names' CAA (D618 §2).
func (service *Service) accountKey() (crypto.Signer, error) {
	kept, err := service.parts.Files.ReadPersistentFile(accountKeyFile)
	switch {
	case err == nil && !madeAt(kept).Before(service.keyChangedAt()):
		return keptAccountKey(kept)
	case err == nil:
		service.parts.Logger.Info("the server's key changed since its ACME account was made; a new one is made",
			slogx.EventKey, "certificateAccountRenewed")
	case !errors.Is(err, instancedir.ErrNotFound):
		return nil, fmt.Errorf("read the ACME account key: %w", err)
	}
	key, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		return nil, fmt.Errorf("make the ACME account key: %w", err)
	}
	encoded, err := x509.MarshalECPrivateKey(key)
	if err != nil {
		return nil, fmt.Errorf("encode the ACME account key: %w", err)
	}
	if err = service.parts.Files.WritePersistentFile(accountKeyFile,
		service.keyPEMMadeNow(encoded)); err != nil {
		return nil, fmt.Errorf("keep the ACME account key: %w", err)
	}
	return key, nil
}

// keep makes a certificate chain and its key the one served, and keeps them.
func (service *Service) keep(chain [][]byte, key *ecdsa.PrivateKey) error {
	var certificatePEM []byte
	for _, der := range chain {
		certificatePEM = append(certificatePEM, pem.EncodeToMemory(&pem.Block{Type: "CERTIFICATE", Bytes: der})...)
	}
	encodedKey, err := x509.MarshalECPrivateKey(key)
	if err != nil {
		return fmt.Errorf("encode the certificate's key: %w", err)
	}
	keyPEM := service.keyPEMMadeNow(encodedKey)
	pair, err := tls.X509KeyPair(certificatePEM, keyPEM)
	if err != nil {
		return fmt.Errorf("the CA's certificate does not match its key: %w", err)
	}
	if err = service.parts.Files.WritePersistentFile(service.parts.FilePrefix+keyFile, keyPEM); err != nil {
		return fmt.Errorf("keep the certificate's key: %w", err)
	}
	if err = service.parts.Files.WritePersistentFile(service.parts.FilePrefix+certificateFile,
		certificatePEM); err != nil {
		return fmt.Errorf("keep the certificate: %w", err)
	}
	service.current.Store(&pair)
	service.made.Store(madeAt(keyPEM).UnixNano())
	service.parts.Logger.Info("obtained the server's certificate",
		slogx.EventKey, "certificateObtained", "domain", service.parts.Domain,
		"expiresAtMs", pair.Leaf.NotAfter.UnixMilli())
	return nil
}

// keptAccountKey is the ACME account's key as its file keeps it.
func keptAccountKey(kept []byte) (crypto.Signer, error) {
	block, _ := pem.Decode(kept)
	if block == nil {
		return nil, errors.New("the ACME account key file holds no key")
	}
	key, err := x509.ParseECPrivateKey(block.Bytes)
	if err != nil {
		return nil, fmt.Errorf("read the ACME account key: %w", err)
	}
	return key, nil
}
