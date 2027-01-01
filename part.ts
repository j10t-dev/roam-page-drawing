// A named part of a page, as it is kept with a drawing. Apart from what finds them, which also runs inside widgets, where
// nothing of Roam's is.

import { arr, int, nul, num, obj, type Static, str, union } from "@earendil-works/pi-roam/v1";

/** A rectangle on the page, in CSS pixels from its top left corner. */
export const Area = obj({ left: num(), top: num(), width: num(), height: num() });
export type Area = Static<typeof Area>;

/**
 * A named part of the page: its name as people see it (`button "Settings"`, `""` without one), the attribute Roam's
 * markup marks it with (`data-coding-rail-foot`, `""` without one), where it is, and the named part around it, by its
 * place in the list.
 */
export const Part = obj({ name: str(), mark: str(), area: Area, within: union([int({ min: 0 }), nul()]) });
export type Part = Static<typeof Part>;

export const Parts = arr(Part);
