// SPDX-License-Identifier: MPL-2.0

/** A box on the page, in CSS px. */
interface Rectangle {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

/** Whether two boxes overlap; boxes whose edges only touch do not. */
function isOverlapping(one: Rectangle, other: Rectangle): boolean {
  return (
    one.left < other.left + other.width &&
    other.left < one.left + one.width &&
    one.top < other.top + other.height &&
    other.top < one.top + one.height
  );
}

/**
 * How far box moves, upward or downward, to clear every box in putSoFar while it lies on picture,
 * each step the least that clears the boxes it then overlaps (D660); and whether it cleared them all,
 * or stopped at the last place on the picture.
 */
function clearingToward(
  box: Rectangle,
  putSoFar: readonly Rectangle[],
  way: { readonly picture: Rectangle; readonly isUpward: boolean },
): { readonly down: number; readonly isClear: boolean } {
  const { picture, isUpward } = way;
  let down = 0;
  // Each step passes at least one box for good, so one more step than there are boxes is enough.
  for (let step = 0; step <= putSoFar.length; step += 1) {
    const at = { ...box, top: box.top + down };
    const overlapped = putSoFar.filter((other) => isOverlapping(at, other));
    if (overlapped.length === 0) {
      return { down, isClear: true };
    }
    const top = isUpward
      ? Math.min(...overlapped.map((other) => other.top)) - box.height
      : Math.max(...overlapped.map((other) => other.top + other.height));
    if (top < picture.top || top + box.height > picture.top + picture.height) {
      return { down, isClear: false };
    }
    down = top - box.top;
  }
  return { down, isClear: false };
}

/**
 * How far, in CSS px downward, a line's box moves to clear the boxes of the lines already put (D660):
 * the foot caption's, then each placed line's, in the track's order. Along its row's way first,
 * upward from the bottom row and downward from the top and the middle, as libass stacks lines, by the
 * least that clears them; the other way when that cannot on picture; else it stays at the last place
 * its own way found on the picture, overlapping. Best effort, never off the picture.
 */
export function clearedOf(
  line: { readonly box: Rectangle; readonly isUpward: boolean },
  putSoFar: readonly Rectangle[],
  picture: Rectangle,
): number {
  const own = clearingToward(line.box, putSoFar, { picture, isUpward: line.isUpward });
  if (own.isClear) {
    return own.down;
  }
  const other = clearingToward(line.box, putSoFar, { picture, isUpward: !line.isUpward });
  return other.isClear ? other.down : own.down;
}
