// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"slices"
	"strings"
)

// The document's form: CycloneDX 1.6 JSON. Fields are in a fixed order, so the bytes are too.
type (
	bom struct {
		// Wire name: CycloneDX's own key, the JSON Schema the document follows.
		Schema       string      `json:"$schema"`
		BOMFormat    string      `json:"bomFormat"`
		SpecVersion  string      `json:"specVersion"`
		SerialNumber string      `json:"serialNumber"`
		Version      int         `json:"version"`
		Metadata     metadata    `json:"metadata"`
		Components   []component `json:"components"`
	}
	metadata struct {
		Timestamp string    `json:"timestamp,omitempty"`
		Component component `json:"component"`
	}
	component struct {
		Type string `json:"type"`
		// Wire name: CycloneDX's own key, the component's reference within the document.
		//nolint:tagliatelle // CycloneDX's own key
		BOMRef     string     `json:"bom-ref"`
		Name       string     `json:"name"`
		Version    string     `json:"version,omitempty"`
		Scope      string     `json:"scope,omitempty"`
		PURL       string     `json:"purl"`
		Hashes     []hash     `json:"hashes,omitempty"`
		Properties []property `json:"properties,omitempty"`
	}
	hash struct {
		Alg     string `json:"alg"`
		Content string `json:"content"`
	}
	property struct {
		Name  string `json:"name"`
		Value string `json:"value"`
	}
)

// The document's constants.
const (
	schemaURL   = "http://cyclonedx.org/schema/bom-1.6.schema.json"
	specVersion = "1.6"
	productName = "orpheum"
)

// document is the SBOM of release tag, its binary's main module mainPath, made of components: sorted
// by purl, dated at timestamp when one is given, numbered serial, or by the content when none is.
func document(tag, mainPath, timestamp, serial string, components []component) ([]byte, error) {
	slices.SortFunc(components, func(one, other component) int { return strings.Compare(one.PURL, other.PURL) })
	product := component{
		Type: "application", Name: productName, Version: tag, PURL: golangPURL(mainPath, tag),
	}
	product.BOMRef = product.PURL
	document := bom{
		Schema: schemaURL, BOMFormat: "CycloneDX", SpecVersion: specVersion, Version: 1,
		Metadata: metadata{Timestamp: timestamp, Component: product}, Components: components,
	}
	if serial == "" {
		content, err := json.Marshal(document)
		if err != nil {
			return nil, fmt.Errorf("the SBOM: %w", err)
		}
		serial = serialOf(content)
	}
	document.SerialNumber = serial
	written, err := json.MarshalIndent(document, "", "  ")
	if err != nil {
		return nil, fmt.Errorf("the SBOM: %w", err)
	}
	return append(written, '\n'), nil
}

// serialOf is a serial number derived from content: a UUID of version 8 (RFC 9562 §5.8) of its
// SHA-256, so the same content is numbered the same.
func serialOf(content []byte) string {
	sum := sha256.Sum256(content)
	uuid := sum[:16]
	uuid[6] = uuid[6]&0x0f | 0x80
	uuid[8] = uuid[8]&0x3f | 0x80
	text := hex.EncodeToString(uuid)
	return "urn:uuid:" + text[:8] + "-" + text[8:12] + "-" + text[12:16] + "-" + text[16:20] + "-" + text[20:]
}

// purlSegment is text percent-encoded as a purl's segment: every byte but a letter, a digit and
// ".-_~" encoded.
func purlSegment(text string) string {
	var encoded strings.Builder
	for _, each := range []byte(text) {
		switch {
		case 'a' <= each && each <= 'z', 'A' <= each && each <= 'Z', '0' <= each && each <= '9',
			strings.IndexByte(".-_~", each) >= 0:
			encoded.WriteByte(each)
		default:
			fmt.Fprintf(&encoded, "%%%02X", each)
		}
	}
	return encoded.String()
}

// purlPath is a purl's namespace and name, each "/"-separated segment encoded.
func purlPath(path string) string {
	segments := strings.Split(path, "/")
	for index, segment := range segments {
		segments[index] = purlSegment(segment)
	}
	return strings.Join(segments, "/")
}

// withVersion is purl with "@" and version, when there is one.
func withVersion(purl, version string) string {
	if version == "" {
		return purl
	}
	return purl + "@" + purlSegment(version)
}
