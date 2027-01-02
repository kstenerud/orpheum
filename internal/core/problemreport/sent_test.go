// SPDX-License-Identifier: AGPL-3.0-or-later

package problemreport_test

import (
	"strings"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/core/problemreport"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
)

// The values the sent form keeps beside the fixture's: a LAN's address, a tailnet's, a host's name.
const (
	email          = "mirela@example.com"
	lanAddress     = "192.168.1.20"
	tailnetAddress = "100.64.1.2"
	publicPeer     = "203.0.113.9:443"
	hostName       = "nas.lan"
)

func sentFixture() problemreport.Report {
	report := fixture()
	report.Components[0].Lines = append(report.Components[0].Lines,
		line(3*time.Second, "a sign-in failed", str("err", "no account for "+email+" from "+lanAddress)),
		line(4*time.Second, "a relay answered", str("peer", publicPeer), str("tailnet", tailnetAddress),
			str("url", "http://"+hostName+":8096/web")))
	return report
}

func TestRender_TheSentFormTagsOnlyPeopleEmailsAndPublicAddresses(t *testing.T) {
	rendered := render(t, sentFixture(), problemreport.Options{Form: problemreport.FormSent})
	if rendered.Summary != rendered.Whole {
		t.Error("the sent form is one text; its summary is not its whole")
	}
	sent := rendered.Whole
	for _, hidden := range []string{userName, email, address, publicPeer, otherTitle} {
		if strings.Contains(sent, hidden) {
			t.Errorf("the sent form shows %q, which it must tag (D920 §3, D349 §10)", hidden)
		}
	}
	for _, kept := range []string{
		title, filePath, deviceName, houseName, nodeName, lanAddress, tailnetAddress, hostName,
	} {
		if !strings.Contains(sent, kept) {
			t.Errorf("the sent form leaves out %q, which it keeps (D920 §3)", kept)
		}
	}
	for _, tag := range []string{"user:", "email:", "address:"} {
		if !strings.Contains(sent, tag) {
			t.Errorf("the sent form has no %s tag where it hid one", tag)
		}
	}
	if strings.Contains(sent, "What each tag stands for") {
		t.Error("the sent form carries the table of what each tag stands for")
	}
	if !strings.Contains(sent, "Sent to the Orpheum project") {
		t.Error("the sent form does not say it is the one sent")
	}
}

func TestRender_TheSentFormFitsWhatTheProjectTakes(t *testing.T) {
	report := fixture()
	padding := strings.Repeat("x", 1000)
	lines := make([]slogx.Line, 0, 5000)
	for at := range 5000 {
		lines = append(lines, line(time.Duration(at)*time.Millisecond, "a step", str("detail", padding)))
	}
	report.Components[0].Lines = lines
	full := render(t, report, problemreport.Options{Form: problemreport.FormFull})
	if len(full.Whole) <= problemreport.SentLimit {
		t.Fatalf("the fixture is %d bytes, not past the sent form's %d", len(full.Whole), problemreport.SentLimit)
	}
	sent := render(t, report, problemreport.Options{Form: problemreport.FormSent}).Whole
	if len(sent) > problemreport.SentLimit {
		t.Fatalf("the sent form is %d bytes, over %d", len(sent), problemreport.SentLimit)
	}
	if !strings.Contains(sent, "This is what is sent.") || !strings.Contains(sent, "left out of what is sent") {
		t.Error("the sent form cut to fit does not say what it left out")
	}
}

func TestSentText_TagsOnlyPeopleEmailsAndPublicAddresses(t *testing.T) {
	markdown := strings.Join([]string{
		"# Filing report",
		"Filed by " + userName + " (" + email + ") from " + address + ", the server at " + lanAddress + ".",
		"- `" + filePath + "`: " + title,
		"  Metadata:",
		"    title           : " + title,
	}, "\n")
	known := []problemreport.Known{
		{Kind: problemreport.KindUser, Value: userName},
		{Kind: problemreport.KindItem, Value: title},
	}
	sent := problemreport.SentText(salt, markdown, known)
	for _, hidden := range []string{userName, email, address} {
		if strings.Contains(sent, hidden) {
			t.Errorf("the sent text shows %q, which it must tag (D920 §3)", hidden)
		}
	}
	if !strings.Contains(sent, "    title           : "+title) || !strings.Contains(sent, "`"+filePath+"`") ||
		!strings.Contains(sent, lanAddress) {
		t.Errorf("the sent text changed what it keeps (D920 §3):\n%s", sent)
	}
	if again := problemreport.SentText(salt, markdown, known); again != sent {
		t.Error("one salt gives the same text another sent text")
	}
}
