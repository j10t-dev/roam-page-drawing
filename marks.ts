// Marks as shapes: how one is drawn, what it takes up and where its words go. It needs nothing of Roam, so the page a
// phone opens can use it too.

import type { Mark, Point, StillPage } from "./drawing.ts";
import { overlap } from "./page-parts.ts";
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
/** How far a mark's number reaches from its middle. */
export const NUMBER_SIZE = 10;

/** How wide a text is where it is painted. */
export type WidthOf = (text: string) => number;

/** The note on one mark as it is painted. It `isMoved` when there was no room where it belongs. */
export type Note = { readonly box: Area; readonly lines: readonly string[]; readonly isMoved: boolean };

/**
 * The note on each of `marks`, in their order: where it belongs if that is free, else in the nearest spot where it covers
 * no other note and no other mark's number. An earlier mark's note is placed first.
 */
export function placedNotes(
	marks: readonly Mark[],
	page: Pick<StillPage, "width" | "height">,
	widthOf: WidthOf,
): (Note | undefined)[] {
	const taken: Area[] = marks.map((mark) => {
		const { x, y } = numberSpot(mark);
		return { left: x - NUMBER_SIZE, top: y - NUMBER_SIZE, width: 2 * NUMBER_SIZE, height: 2 * NUMBER_SIZE };
	});
	return marks.map((mark, index) => {
		const text = mark.text.trim() === "" && mark.kind === "words" ? "…" : mark.text.trim();
		if (text === "") return undefined;
		const lines = noteLines(text, widthOf);
		const size = {
			width: Math.max(...lines.map(widthOf)) + 16,
			height: lines.length * WORDS_ROOM.line + 10,
		};
		// Its own number stands at its corner.
		const { box, isMoved } = freeBox(noteSpot(mark, page), size, { taken: taken.toSpliced(index, 1), page });
		taken.push(box);
		return { box, lines, isMoved };
	});
}

/** `text` broken into lines no wider than a note. */
export function noteLines(text: string, widthOf: WidthOf): string[] {
	return text.split("\n").flatMap((written) => {
		const broken = [""];
		for (const word of written.split(" ")) {
			const longer = `${broken.at(-1)} ${word}`.trim();
			if (widthOf(longer) <= WORDS_ROOM.width - 16) broken[broken.length - 1] = longer;
			else broken.push(word);
		}
		return broken;
	});
}

/** Between a note that moved out of the way and what it moved for. */
const GAP = 4;

/** A box of `size` on `page`, at `wanted` or as near to it as is free of all that is `taken`. */
function freeBox(
	wanted: Point,
	size: Pick<Area, "width" | "height">,
	{ taken, page }: { readonly taken: readonly Area[]; readonly page: Pick<StillPage, "width" | "height"> },
): { readonly box: Area; readonly isMoved: boolean } {
	const clampedLeft = (left: number): number => Math.max(0, Math.min(left, page.width - size.width - 2));
	const clampedTop = (top: number): number => Math.max(0, Math.min(top, page.height - size.height));
	const isFree = (box: Area): boolean =>
		taken.every((other) => {
			const shared = overlap(box, other);
			return shared.width <= 0 || shared.height <= 0;
		});
	const first = { left: clampedLeft(wanted.x), top: clampedTop(wanted.y), ...size };
	if (isFree(first)) return { box: first, isMoved: false };
	// A free spot nearest to the wanted one lines up with it or lies against something taken.
	const lefts = [
		first.left,
		...taken.flatMap(({ left, width }) => [clampedLeft(left + width + GAP), clampedLeft(left - size.width - GAP)]),
	];
	const tops = [
		first.top,
		...taken.flatMap(({ top, height }) => [clampedTop(top + height + GAP), clampedTop(top - size.height - GAP)]),
	];
	let nearest = { box: first, away: Number.POSITIVE_INFINITY };
	for (const left of lefts)
		for (const top of tops) {
			const away = Math.hypot(left - first.left, top - first.top);
			const box = { left, top, ...size };
			if (away < nearest.away && isFree(box)) nearest = { box, away };
		}
	// With no free spot left it stays where it belongs.
	return { box: nearest.box, isMoved: nearest.away < Number.POSITIVE_INFINITY };
}

/** Where the number of `mark` goes: at the corner it starts from, kept on the page. */
export function numberSpot(mark: Mark): Point {
	const start = startOf(mark);
	return { x: Math.max(NUMBER_SIZE + 2, start.x), y: Math.max(NUMBER_SIZE + 2, start.y) };
}

function startOf(mark: Mark): Point {
	switch (mark.kind) {
		case "thing":
		case "box": {
			const { left, top } = anchorOf(mark);
			return { x: left, y: top };
		}
		case "arrow":
			return mark.from;
		case "line":
			return mark.points[0] ?? { x: 0, y: 0 };
		case "words":
			return { x: mark.at.x - 4, y: mark.at.y - 4 };
	}
}

/** Where the note on `mark` starts on the page: under it, inside where the page ends below it, or beside an arrow's end. */
export function noteSpot(mark: Mark, page: Pick<StillPage, "height">): Point {
	if (mark.kind === "words") return mark.at;
	if (mark.kind === "arrow") return { x: mark.from.x + 16, y: Math.max(0, mark.from.y - 15) };
	const { left, top, height } = anchorOf(mark);
	const under = top + height + 8;
	return under + 2 * WORDS_ROOM.line <= page.height ? { x: left, y: under } : { x: left + 14, y: top + 14 };
}
