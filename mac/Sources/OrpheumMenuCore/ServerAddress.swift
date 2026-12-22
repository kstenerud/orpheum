// SPDX-License-Identifier: AGPL-3.0-or-later

import Foundation

/// Where the server is: the address the menu asks and Open Orpheum opens.
public enum ServerAddress {
    /// The environment variable that names another address, http://127.0.0.1:9000 for one. It is
    /// the one way to change the address (mac/README.md).
    public static let environmentKey = "ORPHEUM_MENU_ADDRESS"

    /// The server's port on this machine's loopback, at which a browser is at home: 8441 unless the
    /// install names another (internal/deployment/values.go, thisMachinePortDefault; D334 §4).
    public static let defaultAddress = URL(string: "http://127.0.0.1:8441")!

    /// The address the environment names, the default when it names none, or nil when what it
    /// names is not an http or https address with a host.
    public static func from(environment: [String: String]) -> URL? {
        guard let text = nonEmpty(environment[environmentKey]) else {
            return defaultAddress
        }
        guard let components = URLComponents(string: text),
              let scheme = components.scheme?.lowercased(), scheme == "http" || scheme == "https",
              let host = components.host, !host.isEmpty,
              let url = components.url
        else {
            return nil
        }
        return url
    }

    /// The health answer's address: the API's prefix, /api/v1, and /health
    /// (internal/core/api/server.go, Prefix; health.go). A path in the address is replaced, as the
    /// server serves its API from its root.
    public static func health(at address: URL) -> URL {
        URL(string: "/api/v1/health", relativeTo: address)!.absoluteURL
    }

    /// The compatibility question's address, asked as version 2 of the answer by a native app
    /// (discovery/compat: Path, QuestionOf; D785). Its answer's release is the server's version,
    /// which it gives to anyone with no sign-in (D586 §3, §6), and which every version of the answer
    /// carries under that name, so a server answering version 1 is read the same.
    public static func compat(at address: URL) -> URL {
        URL(string: "/.well-known/orpheum/compat?answerVersion=2&role=native", relativeTo: address)!.absoluteURL
    }
}
