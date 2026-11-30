// SPDX-License-Identifier: AGPL-3.0-or-later

import Foundation

/// What the menu says of the server, read from its health answer the way any client reads it
/// (mac-app.md, The pieces): the program reads no database and holds no secret.
public enum ServerState: Equatable, Sendable {
    /// Nothing has been asked yet: the program has just started.
    case checking
    /// The server answers ready.
    case running
    /// The server answers, but is starting or updating its database; detail says which, in words.
    case starting(detail: String?)
    /// Nothing listens at the address: the server is not running.
    case stopped
    /// The server answers wrong, or not at all in time, or says it is degraded; reason says why.
    case problem(reason: String)
}

/// The body of GET /api/v1/health (internal/core/api/health.go, HealthOutput): status is one of
/// starting, migrating, ready or degraded; reasons may be null.
struct HealthAnswer: Decodable {
    let status: String
    let detail: String?
    let reasons: [String]?
}

extension ServerState {
    /// The state a health answer says: its HTTP status and body. The server answers 200 while it
    /// starts, migrates or is ready, and 503 when degraded, with the same body (health.go).
    public static func of(httpStatus: Int, body: Data) -> ServerState {
        guard httpStatus == 200 || httpStatus == 503 else {
            return .problem(reason: Words.answeredHTTPStatus(httpStatus))
        }
        guard let answer = try? JSONDecoder().decode(HealthAnswer.self, from: body) else {
            return .problem(reason: Words.unreadableAnswer)
        }
        let detail = nonEmpty(answer.detail)
        switch answer.status {
        case "ready":
            return .running
        case "starting":
            return .starting(detail: detail)
        case "migrating":
            return .starting(detail: Words.migrating(detail))
        case "degraded":
            // The server's detail says what failed in a few words and its reasons say why at length
            // (cmd/orpheum/serve.go, stayDegraded), so the menu's short line prefers the detail.
            let firstReason = (answer.reasons ?? []).compactMap { nonEmpty($0) }.first
            let reason = detail ?? firstReason ?? Words.noReasonGiven
            return .problem(reason: reason)
        default:
            return .problem(reason: Words.unknownStatus(answer.status))
        }
    }

    /// The state a failed request says. Refused means nothing listens, so the server is stopped;
    /// a timeout means something listens but does not answer, which is a problem.
    public static func of(failure: Error) -> ServerState {
        guard let urlError = failure as? URLError else {
            return .problem(reason: Words.cannotReach)
        }
        switch urlError.code {
        case .cannotConnectToHost:
            return .stopped
        case .timedOut:
            return .problem(reason: Words.notAnswering)
        default:
            return .problem(reason: Words.cannotReach)
        }
    }
}

/// The text, trimmed, or nil when nothing is left.
func nonEmpty(_ text: String?) -> String? {
    guard let trimmed = text?.trimmingCharacters(in: .whitespacesAndNewlines), !trimmed.isEmpty else {
        return nil
    }
    return trimmed
}
