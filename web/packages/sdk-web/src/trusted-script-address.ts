// SPDX-License-Identifier: MPL-2.0

/** The page's Trusted Types policies made here, by name. */
const policies = new Map<string, unknown>();

/** The method name of holder, or undefined where it has none. */
function methodOf(holder: unknown, name: string): unknown {
  if ((typeof holder !== "object" && typeof holder !== "function") || holder === null) {
    return undefined;
  }
  const method: unknown = Reflect.get(holder, name);
  return typeof method === "function" ? method : undefined;
}

/**
 * A script's address as the page may hand it to a script sink (a script element's src, a Worker's
 * constructor): through the page's Trusted Types policy policyName, which gives address and refuses
 * any other, so the content policy the client's pages report on (`require-trusted-types-for
 * 'script'`, internal/core/webclient) notes nothing, and would refuse nothing were it enforced; the
 * address itself where the browser has no Trusted Types (Safari; an older Firefox). A policy is made
 * once per name: a second address asked under a name refuses, as any other address does.
 */
export function trustedScriptAddress(policyName: string, address: string): unknown {
  const trustedTypes: unknown = Reflect.get(globalThis, "trustedTypes");
  const createPolicy = methodOf(trustedTypes, "createPolicy");
  if (typeof createPolicy !== "function") {
    return address;
  }
  let policy = policies.get(policyName);
  if (policy === undefined) {
    policy = Reflect.apply(createPolicy, trustedTypes, [
      policyName,
      {
        createScriptURL: (asked: string) => {
          if (asked !== address) {
            throw new TypeError(`${policyName} gives only ${address}`);
          }
          return asked;
        },
      },
    ]);
    policies.set(policyName, policy);
  }
  const createScriptURL = methodOf(policy, "createScriptURL");
  if (typeof createScriptURL !== "function") {
    throw new TypeError(`the Trusted Types policy ${policyName} has no createScriptURL`);
  }
  return Reflect.apply(createScriptURL, policy, [address]);
}
