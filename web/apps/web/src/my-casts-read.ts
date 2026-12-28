// SPDX-License-Identifier: MPL-2.0

/**
 * The casts this device sends or receives (listMyCasts), as a cast's remote reads them: its session's
 * read, which the cast started here handed its answer (myCastsKey, D478), and a read again for the
 * film it has moved on to since. The remote's views hold no server client of their own (D647).
 */

import { listMyCasts, myCastsKey, type Cast } from "./cast.ts";
import { useServices } from "./services.ts";
import { useResource, type Resource } from "./use-resource.ts";

/**
 * This device's casts as the remote of the cast castId reads them, under its key: kept on a reload,
 * so the answer the cast's start handed stands for the first read; and how to read them again. None
 * read, and an empty list, for no cast (undefined).
 */
export function useMyCastsRead(
  castId: number | undefined,
): [Resource<readonly Cast[]>, () => void] {
  const { api } = useServices();
  return useResource(
    castId === undefined ? "my-casts/none" : myCastsKey(castId),
    async () => (castId === undefined ? [] : await listMyCasts(api)),
    { isKeptOnReload: true },
  );
}

/**
 * This device's casts read again for the cast castId once it plays movedTo, a file other than the
 * one its session's read named; none read, and an empty list, where movedTo is undefined.
 */
export function useMyCastsReadAgain(
  castId: number,
  movedTo: number | undefined,
): Resource<readonly Cast[]> {
  const { api } = useServices();
  const [again] = useResource(
    movedTo === undefined ? "cast-item/first" : `${myCastsKey(castId)}/file/${String(movedTo)}`,
    async () => (movedTo === undefined ? [] : await listMyCasts(api)),
  );
  return again;
}
