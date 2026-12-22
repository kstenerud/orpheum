// SPDX-License-Identifier: AGPL-3.0-or-later

import Foundation

/// What one look at the server found: its state, and its release when it said one.
public struct Reading: Equatable, Sendable {
    public let state: ServerState
    public let release: String?

    public init(state: ServerState, release: String?) {
        self.state = state
        self.release = release
    }
}

/// The body of the compatibility answer, of which the menu reads only the release
/// (discovery/compat/versions.go, AnswerV1 and AnswerV2: every version names it so); every other
/// key is passed over.
struct CompatAnswer: Decodable {
    let release: String?
}

/// Asks the server at an address for its health and its version. The request itself is a function
/// handed in, so the tests answer it without a network.
public struct Probe: Sendable {
    /// One GET: the answer's HTTP status and body, or the error that kept it from answering.
    public typealias Fetch = @Sendable (URL) async throws -> (status: Int, body: Data)

    public let address: URL
    private let fetch: Fetch

    public init(address: URL, fetch: @escaping Fetch) {
        self.address = address
        self.fetch = fetch
    }

    /// Looks once: the health answer's state, and, when the server answered at all, its release.
    public func look() async -> Reading {
        let state: ServerState
        do {
            let answer = try await fetch(ServerAddress.health(at: address))
            state = ServerState.of(httpStatus: answer.status, body: answer.body)
        } catch {
            return Reading(state: ServerState.of(failure: error), release: nil)
        }
        return Reading(state: state, release: await release())
    }

    /// The server's release from the compatibility answer, or nil when it did not give one.
    private func release() async -> String? {
        guard let answer = try? await fetch(ServerAddress.compat(at: address)), answer.status == 200,
              let compat = try? JSONDecoder().decode(CompatAnswer.self, from: answer.body)
        else {
            return nil
        }
        return nonEmpty(compat.release)
    }

    /// A Fetch over HTTP with URLSession, which waits at most timeout seconds and keeps nothing.
    public static func overHTTP(timeout: TimeInterval) -> Fetch {
        let configuration = URLSessionConfiguration.ephemeral
        configuration.timeoutIntervalForRequest = timeout
        configuration.timeoutIntervalForResource = timeout
        configuration.requestCachePolicy = .reloadIgnoringLocalCacheData
        let session = URLSession(configuration: configuration)
        return { url in
            let (body, response) = try await session.data(from: url)
            let status = (response as? HTTPURLResponse)?.statusCode ?? 0
            return (status: status, body: body)
        }
    }
}
