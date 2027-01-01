// What runs inside an open widget, where the page itself can't look: the widget pictures itself and names its parts, as
// the page does. `scripts/build-look-inside.ts` makes it the text Roam hands to the widget: run that after a change here,
// in `page-picture.ts` or in `page-parts.ts`.

import { namedParts } from "./page-parts.ts";
import { pagePicture } from "./page-picture.ts";
import type { Part } from "./part.ts";

/** A widget as it shows now: its picture as a data address, and its named parts from its own top left corner. */
export async function lookInside(notShown: string): Promise<{ readonly picture: string; readonly parts: Part[] }> {
	const { parts } = namedParts(document);
	// What a widget answers has to fit into one megabyte.
	const picture = (await pagePicture(notShown)).toDataURL("image/webp", 0.9);
	return { picture, parts };
}
