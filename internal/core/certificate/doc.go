// SPDX-License-Identifier: AGPL-3.0-or-later

// Package certificate obtains and renews an HTTPS certificate by ACME DNS-01: the server's public
// name's (D243 §6), its challenge's TXT record set through Cloudflare with the admin's scoped token,
// or the wildcard of the names the core's discovery gives it, the record set through the discovery
// (D273); the certificate kept in the instance's persistent directory, since a CA
// limits how often it issues one for a name; and the current one handed to the HTTPS listener,
// a renewed one served as soon as it is kept. A household's own discovery proves its name by
// TLS-ALPN-01 instead (Parts.TLSALPN, D603): the listener serves the challenge's certificate, and
// cmd/orpheum keeps the files in its state_dir.
//
// # Invariants
//
//   - A certificate is obtained by proving the name with a DNS-01 record that is removed again,
//     served at once and kept for the next start.
//     TestObtain_ProvesTheNameByDNSServesTheCertificateAndKeepsIt.
//   - The certificate's key is ECDSA P-384, as Let's Encrypt recommends since 2026-12-03; the ACME
//     account's key is another job and stays P-256. TestObtain_AsksForACertificateOnAP384Key.
//   - A wildcard is proven by the name under it, as RFC 8555 §7.1.3 says, and each certificate is
//     kept under its own prefix, apart from the others.
//     TestObtain_AWildcardIsProvenByTheNameUnderItAndKeptApart; through a discovery,
//     internal/core/discovery's TestSetTXT_ACertificateForTheCoresNamesIsObtainedThroughTheDiscovery.
//   - By TLS-ALPN-01, the name is proven with no DNS by the listener the certificates are handed
//     to, and the challenge's certificate is served only to a handshake by acme-tls/1, for the name
//     being proven, while it is answered (RFC 8737).
//     TestObtain_ProvesTheNameByTLSALPNOnTheListenerItServes,
//     TestGetCertificate_ServesTheChallengesCertificateForItsNameAloneWhileAnswered; renewed while
//     running, cmd/orpheum's TestServeOwnDiscovery_ObtainsItsCertificateByTLSALPNAndRenewsItWhileRunning.
//   - A renewal is asked for when there is none, or when it expires within a month, a third of
//     Let's Encrypt's ninety days. TestQueueRenewal_AsksWhenThereIsNoneOrItExpiresWithinAMonth.
//   - A token not set or refused fails the renewal for the admin to fix, and asks the CA nothing.
//     TestHandleRenew_ARefusedTokenFailsForTheAdminToFix.
//   - Every ACME request goes through the outbound client it is given. Review-only: the acme
//     package takes it as its HTTPClient.
//
// # Read before changing
//
//   - D243 §6: the name, DNS-01 through Cloudflare, the record never proxied.
//   - D273, and the discovery spec's §3.7: the wildcard, its record set through the discovery.
//   - RFC 8555: ACME; golang.org/x/crypto/acme speaks it.
//
// # Where to change
//
//   - certificate.go: the service, obtaining, renewing and keeping. certificatetest/: a fake CA.
package certificate
