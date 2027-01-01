// Marks as shapes: how one is drawn, what it takes up and where its words go. It needs nothing of Roam, so the page a
// phone opens can use it too.

import type { Mark, Point, StillPage } from "./drawing.ts";
import type { Area } from "./part.ts";

/** How high a thing is before its number and its note go by the click, and its free room is more than the thing. */
export const LARGE = 120;

/** What a person draws by dragging. */
export type Drawn = Exclude<Mark, { readonly kind: "thing" }>;

/** The mark a press of `kind` at `at` starts. */
export function startedMark(kind: Drawn["kind"], at: Point): Drawn {
	switch (kind) {
		case "box":
		case "arrow":
			return { kind, from: at, to: at, text: "" };
		case "line":
			return { kind, points: [at], text: "" };
		case "words":
			return { kind, at, text: "" };
	}
}

/** `mark` once the pointer has moved on to `to`. Words go along with it. */
export function drawnTo(mark: Drawn, to: Point): Drawn {
	switch (mark.kind) {
		case "box":
		case "arrow":
			return { ...mark, to };
		case "line":
			return { ...mark, points: [...mark.points, to] };
		case "words":
			return { ...mark, at: to };
	}
}

/** Whether nothing would be left of `mark`: words without a word. */
export function isBlank(mark: Mark): boolean {
	return mark.kind === "words" && mark.text.trim() === "";
}

/** The rectangle with the corners `one` and `other`. */
export function areaBetween(one: Point, other: Point): Area {
	return {
		left: Math.min(one.x, other.x),
		top: Math.min(one.y, other.y),
		width: Math.abs(one.x - other.x),
		height: Math.abs(one.y - other.y),
	};
}

/** The rectangle `mark` takes up. Words count as the spot they start at. */
export function areaOf(mark: Mark): Area {
	switch (mark.kind) {
		case "thing":
			return mark.area;
		case "box":
		case "arrow":
			return areaBetween(mark.from, mark.to);
		case "line": {
			const xs = mark.points.map(({ x }) => x);
			const ys = mark.points.map(({ y }) => y);
			return areaBetween({ x: Math.min(...xs), y: Math.min(...ys) }, { x: Math.max(...xs), y: Math.max(...ys) });
		}
		case "words":
			return areaBetween(mark.at, mark.at);
	}
}

/** Where the number and the note of `mark` go: by all of it, or by the click where the thing is large. */
export function anchorOf(mark: Mark): Area {
	return mark.kind === "thing" && mark.area.height > LARGE ? areaBetween(mark.at, mark.at) : areaOf(mark);
}

/** The room the words drawn on the picture have at most, and that of one of their lines. */
export const WORDS_ROOM = { width: 296, line: 20 };

/** Where the note on `mark` starts on the page: under it, inside where the page ends below it, or beside an arrow's end. */
export function noteSpot(mark: Mark, page: Pick<StillPage, "height">): Point {
	if (mark.kind === "words") return mark.at;
	if (mark.kind === "arrow") return { x: mark.from.x + 16, y: Math.max(0, mark.from.y - 15) };
	const { left, top, height } = anchorOf(mark);
	const under = top + height + 8;
	return under + 2 * WORDS_ROOM.line <= page.height ? { x: left, y: under } : { x: left + 14, y: top + 14 };
}
