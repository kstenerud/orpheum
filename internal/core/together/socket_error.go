// SPDX-License-Identifier: AGPL-3.0-or-later

package together

// The error message, in the API's one shape (D675 §8): a command refused, the connection going on,
// or the error a connection ends with, its close next.

// VersionRefusal is what a device's message of version v is answered with when v is not
// ProtocolVersion, and whether it is refused: an ending error, code versionMismatch, the connection
// closed after it, and nothing in it acted on, since a field may say another thing in another
// version (a group's state was "Idle" in 2 and is "idle" in 3). A page left open across an update
// reloads on it, and comes back with the client the core serves (cut-a §5.1).
func VersionRefusal(v int) (Outbound, bool) {
	if v == ProtocolVersion {
		return Outbound{}, false
	}
	return Ending(codeVersionMismatch, "this page speaks another version of the protocol than the server's"), true
}

// UnknownKeyRefusal is what a device's message is answered with when it has a key no message of
// ProtocolVersion has (D670): a refusal, code unknownKey, naming the key, the connection going on, in the version
// the core speaks, and nothing in it acted on. The device sent something this core does not know:
// a page older or newer than the core reloads for the client it serves, and a client that cannot
// reload, a native app's, tells its person to update. A page of the core's own client so refused
// is a bug in that client.
func UnknownKeyRefusal(key string) Outbound {
	refusal := Refusal(codeUnknownKey, "a message has a key the protocol does not have", 0)
	refusal.Key = key
	return refusal
}

// SocketError is an error message's error, in the API's one shape (D675 §8): a code of the API's one
// set, which a device acts on, and a message for its log. The live channel's error is the same.
type SocketError struct {
	Code    string `json:"code"`
	Message string `json:"message"`
}

// Refusal is a command refused, nothing in it acted on, the connection going on (D675 §8): an error
// message that does not end, carrying the command's basedOnSeq.
func Refusal(code, message string, basedOnSeq int64) Outbound {
	isEnding := false
	return Outbound{
		V: ProtocolVersion, Type: MessageError, Error: &SocketError{Code: code, Message: message},
		Ends: &isEnding, BasedOnSeq: basedOnSeq,
	}
}

// Ending is the error a connection is ended with (D675 §8): the last message before its close, whose
// reason is the error's code.
func Ending(code, message string) Outbound {
	isEnding := true
	return Outbound{
		V: ProtocolVersion, Type: MessageError, Error: &SocketError{Code: code, Message: message}, Ends: &isEnding,
	}
}

// refusalWords is the message a command refused for code carries, for the device's log.
func refusalWords(code string) string {
	switch code {
	case codeForbidden:
		return "this member may not give this command"
	case codeStale:
		return "the group changed since the command's basedOnSeq"
	case codeNotFound:
		return "the command names nothing the session has"
	default:
		return "the command is not one the server takes"
	}
}

// ErrorCode is an error message's code; "" for any other message.
func (message Outbound) ErrorCode() string {
	if message.Type != MessageError || message.Error == nil {
		return ""
	}
	return message.Error.Code
}

// IsEnding is whether message is an ending error, after which the socket closes.
func (message Outbound) IsEnding() bool {
	return message.Type == MessageError && message.Ends != nil && *message.Ends
}
