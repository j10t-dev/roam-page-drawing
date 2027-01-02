// The canvases of a page held still, as the plugins that draw on them remember them: what lies under a mark there, in
// words. They are remembered at the press and looked at only when the drawing is sent.

import type { CanvasReader, DrawnAt } from "./contract.web.ts";
import { holds } from "./page-parts.ts";
import type { Area } from "./part.ts";

/**
 * What those of `canvases` that one of `readers` draws on show under a mark. Each comes with what has opened over it:
 * a mark on that isn't about the canvas.
 */
export function drawnUnder(
	canvases: ReadonlyMap<HTMLCanvasElement, readonly Area[]>,
	readers: readonly CanvasReader[],
): DrawnAt {
	const held = [...canvases].flatMap(([canvas, over]) =>
		readers.flatMap(({ hold }) => {
			const drawnAt = unlessItFails(() => hold(canvas));
			return drawnAt === undefined ? [] : [{ over, drawnAt }];
		}),
	);
	return (area) =>
		held.flatMap(({ over, drawnAt }) =>
			over.some((opened) => holds(opened, area)) ? [] : (unlessItFails(() => drawnAt(area)) ?? []),
		);
}

/** What `ask` answers. A fault of another plugin is told to the page, and keeps nobody from drawing or sending. */
function unlessItFails<T>(ask: () => T): T | undefined {
	try {
		return ask();
	} catch (error) {
		reportError(error);
		return undefined;
	}
}
