// SPDX-License-Identifier: AGPL-3.0-or-later

package rtcapi

import (
	"bytes"
	"testing"

	"github.com/pion/webrtc/v4"
)

// Whatever messages a page sends on a channel, the request they make is gathered without a panic:
// it ends once, and a request taken whole holds the body sent, no more than MaxRequestBodyBytes and
// as long as its head declared, and none of the head's headers naming where it came from.
func FuzzRequestReader(f *testing.F) {
	f.Add([]byte(`{"method":"GET","path":"/titles?x=1","headers":{"accept":["*/*"]}}`), true, []byte{}, uint16(1))
	f.Add([]byte(`{"method":"POST","path":"/","headers":{"Content-Length":["5"],"origin":["http://x"]}}`),
		true, []byte("hello"), uint16(2))
	f.Add([]byte(`{"method":"PUT","path":"/a","headers":{"content-length":["3"],"X-Forwarded-For":["1"]}}`),
		true, []byte("hello"), uint16(3))
	f.Add([]byte(`{"method":"POST","path":"/","headers":{"Content-Length":["1","2"],"Host":["h"]}}`),
		true, []byte("ab"), uint16(1))
	f.Add([]byte(`{"method":"GET","path":"http://x/"}`), true, []byte{}, uint16(0))
	f.Add([]byte(`{"method":"GET","path":"/"}`), false, []byte("x"), uint16(1))
	f.Add([]byte(`{"method":"GET","path":"/","headers":{"upgrade":["websocket"],"connection":["Upgrade"]}}`),
		true, []byte(`{"messages":2}`), uint16(4))
	f.Fuzz(func(t *testing.T, head []byte, isText bool, body []byte, size uint16) {
		reader := &requestReader{done: make(chan struct{}), credit: newCredit(1)}
		sent := sendRequest(reader, webrtc.DataChannelMessage{IsString: isText, Data: head}, body, int(size))
		select {
		case <-reader.done:
		default:
			return
		}
		request, err := reader.request(t.Context(), "peer")
		if err != nil {
			return
		}
		switch {
		case !bytes.Equal(reader.body.Bytes(), sent):
			t.Errorf("the body %q; %q was sent", reader.body.Bytes(), sent)
		case len(sent) > MaxRequestBodyBytes:
			t.Errorf("a body of %d bytes was taken", len(sent))
		case reader.declared >= 0 && len(sent) != reader.declared:
			t.Errorf("a body of %d bytes was taken; its head declared %d", len(sent), reader.declared)
		}
		for name := range request.Header {
			if isWhereFrom(name) {
				t.Errorf("the head's %q was believed: %q", name, head)
			}
		}
	})
}

// sendRequest sends reader a head, then body in messages of size bytes and the empty one that ends
// it, until the request ends, then one more, as a client's grant; it returns the body sent before the
// request ended whole, or nil when it ended failed or did not end.
func sendRequest(reader *requestReader, head webrtc.DataChannelMessage, body []byte, size int) []byte {
	size = max(size, 1)
	messages := []webrtc.DataChannelMessage{head}
	for start := 0; start < len(body); start += size {
		messages = append(messages, webrtc.DataChannelMessage{Data: body[start:min(start+size, len(body))]})
	}
	messages = append(messages, webrtc.DataChannelMessage{}, webrtc.DataChannelMessage{IsString: true, Data: body})
	var sent []byte
	for index, message := range messages {
		if reader.isDone {
			if !reader.isUpgrade {
				reader.take(message) // a grant of credit, or nothing
			}
			break
		}
		reader.take(message)
		if index > 0 {
			sent = append(sent, message.Data...)
		}
	}
	if reader.failed != nil {
		return nil
	}
	return sent
}
