// What other plugins' pages may add: what the canvases they draw on show. A page can't see what a picture in a canvas is
// of, so its plugin says it, and the agent that gets a drawing is told what lies under each mark.

import { collect, type FacetSelf, type TableItem } from "@earendil-works/pi-roam/v1";
import type { Area } from "./part.ts";
import { drawingPlugin } from "./plugin.ts";

export type { Area } from "./part.ts";

/**
 * What a canvas showed under `area`, which is in CSS pixels from the window's top left corner and has no size for a spot:
 * each thing in words for an agent, the most covered first. Asked when a drawing is sent, which may be much later.
 */
export type DrawnAt = (area: Area) => readonly string[];

/** A plugin that can say what its canvases show. */
export type CanvasReader = {
	/** Its name: `<plugin>.<name>`. */
	readonly reader: string;
	/**
	 * Remembers how `canvas` shows now, or nothing for a canvas of somebody else. Called for each canvas the moment a
	 * person holds the page still, who waits for it: leave all work to the function it gives.
	 */
	readonly hold: (canvas: HTMLCanvasElement) => DrawnAt | undefined;
};

/** Every plugin's reader, by its name in plugin order: the first wins a name, a second is reported. */
export const CanvasReaders = drawingPlugin.registry<
	readonly CanvasReader[],
	ReadonlyMap<string, TableItem<CanvasReader>>
>("canvas-readers", { version: 1 });

/** Adds `reader`: what its canvases show is told with each drawing on them. */
export function canvasReader(self: FacetSelf, reader: CanvasReader): void {
	collect(self, CanvasReaders, [reader]);
}
