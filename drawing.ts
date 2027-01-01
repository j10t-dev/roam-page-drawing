// A drawing on a page that was held still: its marks, and the words an agent reads about them.

import { arr, int, lit, nullable, num, obj, SessionId, type Static, str, union } from "@earendil-works/pi-roam/v1";
import type { SentNotes } from "./contract.ts";
import { isContainer, isControl, overlap } from "./page-parts.ts";
import { Area, type Part, Parts } from "./part.ts";

/** How many marks one drawing takes. */
export const MOST_MARKS = 30;

const Point = obj({ x: num(), y: num() });
/** A spot on the page, in CSS pixels from its top left corner. */
export type Point = Static<typeof Point>;

const text = str({ max: 500 });
const Mark = union([
	obj({ kind: lit("thing"), at: Point, area: Area, name: str(), text }),
	obj({ kind: lit("box"), from: Point, to: Point, text }),
	obj({ kind: lit("arrow"), from: Point, to: Point, text }),
	obj({ kind: lit("line"), points: arr(Point, { min: 1 }), text }),
	obj({ kind: lit("words"), at: Point, text }),
]);
/**
 * One thing drawn, or clicked (`thing`: where, what it takes up and what it is called), and the note on it, which may be
 * blank. An arrow points at `to`.
 */
export type Mark = Static<typeof Mark>;

/** The page as it was when it was held still: its picture as a data address, and what it showed where. */
export const StillPage = obj({
	id: str(),
	address: str(),
	width: int({ min: 1 }),
	height: int({ min: 1 }),
	picture: str(),
	parts: Parts,
});
export type StillPage = Static<typeof StillPage>;

/** What the picture that is sent shows: the page around the marks, all of it, or at least a part chosen by hand. */
const Shows = union([lit("marks"), lit("page"), Area]);
export type Shows = Static<typeof Shows>;

/**
 * What a person adds to the still page `still`, with the id it will be sent under, so that sending the same twice counts
 * once.
 */
export const Drawing = obj({
	still: str(),
	requestId: str(),
	marks: arr(Mark, { max: MOST_MARKS }),
	shows: Shows,
	sentence: str({ max: 4000 }),
	session: nullable(SessionId),
});
export type Drawing = Static<typeof Drawing>;

/** How high a thing is before its number and its note go by the click, and its free room is more than the thing. */
const LARGE = 120;

/**
 * The thing on the page a click at `at` means: the smallest one there, or the button or link around that. In the free
 * room of something large, it is the spot alone.
 */
export function clickedThing(at: Point, parts: readonly Part[]): Extract<Mark, { readonly kind: "thing" }> | undefined {
	const spot = areaBetween(at, at);
	const around = aroundOf(spot, parts);
	const thing = around.find(isControl) ?? around[0];
	if (thing === undefined) return undefined;
	const isSpot = isContainer(thing) && thing.area.height > LARGE;
	const named = around.find(({ name }) => name !== "");
	const name =
		thing.name !== "" && !isSpot ? thing.name : named === undefined ? "part of the page" : `part of ${named.name}`;
	return { kind: "thing", at, area: isSpot ? spot : thing.area, name, text: "" };
}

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

/** How much of the page is shown around the marks, so that an agent sees where they are. */
const ROOM = 160;
/** What a mark's line, and the number beside it, take up around it. */
const LINE_ROOM = 12;
/** The room the words drawn on the picture have at most, and that of one of their lines. */
export const WORDS_ROOM = { width: 296, line: 20 };

/** The part of `page` the picture shows. No mark is ever left out of it. */
export function sentArea(
	{ marks, shows }: Pick<Drawing, "marks" | "shows">,
	page: Pick<StillPage, "width" | "height">,
): Area {
	const all = { left: 0, top: 0, width: page.width, height: page.height };
	if (shows === "page" || (shows === "marks" && marks.length === 0)) return all;
	const room = shows === "marks" ? ROOM : LINE_ROOM;
	const drawn = marks
		.flatMap((mark) => (mark.text.trim() === "" ? [areaOf(mark)] : [areaOf(mark), noteArea(mark, page)]))
		.map(({ left, top, width, height }) => ({
			left: left - room,
			top: top - room,
			width: width + 2 * room,
			height: height + 2 * room,
		}));
	const areas = shows === "marks" ? drawn : [shows, ...drawn];
	const left = Math.min(...areas.map((area) => area.left));
	const top = Math.min(...areas.map((area) => area.top));
	const right = Math.max(...areas.map((area) => area.left + area.width));
	const bottom = Math.max(...areas.map((area) => area.top + area.height));
	return overlap(all, { left, top, width: right - left, height: bottom - top });
}

/** Where the note on `mark` starts on the page: under it, inside where the page ends below it, or beside an arrow's end. */
export function noteSpot(mark: Mark, page: Pick<StillPage, "height">): Point {
	if (mark.kind === "words") return mark.at;
	if (mark.kind === "arrow") return { x: mark.from.x + 16, y: Math.max(0, mark.from.y - 15) };
	const { left, top, height } = anchorOf(mark);
	const under = top + height + 8;
	return under + 2 * WORDS_ROOM.line <= page.height ? { x: left, y: under } : { x: left + 14, y: top + 14 };
}

/** The most room the note on `mark` can take: how wide letters are is only known where they are painted. */
function noteArea(mark: Mark, page: Pick<StillPage, "width" | "height">): Area {
	const { x, y } = noteSpot(mark, page);
	const lines = mark.text.split("\n").reduce((count, line) => count + Math.ceil((line.length + 1) / 20), 0);
	const left = Math.max(0, Math.min(x, page.width - WORDS_ROOM.width));
	return { left, top: y, width: WORDS_ROOM.width, height: lines * WORDS_ROOM.line };
}

/** The shortest words for where `mark` is: the named part right around it, or the nearest one. */
export function shortPlace(mark: Mark, parts: readonly Part[]): string {
	if (mark.kind === "thing") return mark.name;
	const target = targetOf(mark);
	const around = aroundOf(target, parts).find(({ name }) => name !== "");
	const near = neighbours(target, parts)[0];
	return [around?.name, near === undefined ? undefined : `${near.side} ${near.part.name}`]
		.filter((words) => words !== undefined)
		.join(", ");
}

/** The notes the message lists, by the numbers of `marks`: each in the person's words, or what the mark is on. */
export function listedNotes(marks: readonly Mark[], parts: readonly Part[]): SentNotes["notes"] {
	return marks.map((mark, index) => ({ number: index + 1, words: mark.text.trim() || shortPlace(mark, parts) }));
}

/** What the agent reads with the picture, after the person's own words: the page and each mark with what is under it. */
export function drawingMessage(
	{ marks, shows }: Pick<Drawing, "marks" | "shows">,
	{ address, width, height, parts }: Omit<StillPage, "id" | "picture">,
): string {
	const sent = sentArea({ marks, shows }, { width, height });
	const isWhole = sent.width === width && sent.height === height;
	// What is open on a page is in the address too: a file's path, in the piece that starts with this.
	const shownAddress = isWhole ? address : (address.split("/-/")[0] ?? "");
	const lines = marks.map((mark, index) => {
		const target = targetOf(mark);
		const note = mark.kind === "words" || mark.text.trim() === "" ? "" : `${mark.text.trim()}\n   `;
		return `${index + 1}. ${note}${markWords(mark)}\n${placeWords(target, withoutUnseen(parts, { sent, target }))}`;
	});
	return [
		`The picture is a page of Pi Roam with my drawing on it. The page was ${width} × ${height} px, at \`${shownAddress}\`.${isWhole ? "" : ` The picture shows ${areaWords(sent)} of it.`}`,
		...(lines.length === 0
			? []
			: [
					"My marks, by the number beside each. Places are in the page's pixels, from its top left corner. A `data-…` name is an attribute in the markup of Roam or one of its plugins: search their source for it to find the component. What stands so after a widget's name is its id.",
					...lines,
				]),
	].join("\n\n");
}

/**
 * `parts` without the names of those not all in the picture: what was left out of it stays out of the words. What
 * `target` lies in keeps its name, and a part partly shown the attribute it has in the markup.
 */
function withoutUnseen(
	parts: readonly Part[],
	{ sent, target }: { readonly sent: Area; readonly target: Area },
): readonly Part[] {
	return parts.map((part) => {
		if (holds(sent, part.area) || holds(part.area, target)) return part;
		const shared = overlap(part.area, sent);
		return { ...part, name: "", mark: shared.width > 0 && shared.height > 0 ? part.mark : "" };
	});
}

function markWords(mark: Mark): string {
	switch (mark.kind) {
		case "thing":
			return `I clicked ${mark.name}, at ${pointWords(mark.at)}.${mark.area.width === 0 ? "" : ` It takes up ${areaWords(mark.area)}.`}`;
		case "box":
			return `A box, ${areaWords(areaOf(mark))}.`;
		case "arrow":
			return `An arrow from ${pointWords(mark.from)} to ${pointWords(mark.to)}. What follows is about its tip.`;
		case "line":
			return `A line drawn by hand, ${areaWords(areaOf(mark))}.`;
		case "words":
			return `The words "${mark.text.trim()}", at ${pointWords(mark.at)}.`;
	}
}

/** What `mark` is about: where an arrow points or a click was, else all it takes up. */
function targetOf(mark: Mark): Area {
	if (mark.kind === "arrow") return areaBetween(mark.to, mark.to);
	return mark.kind === "thing" ? areaBetween(mark.at, mark.at) : areaOf(mark);
}

/** How many parts are named of those around a mark, under it and next to it. */
const MOST_AROUND = 4;
const MOST_UNDER = 8;
const MOST_NEAR = 3;

function placeWords(target: Area, parts: readonly Part[]): string {
	const around = aroundOf(target, parts)
		.filter(({ name, mark }) => name !== "" || mark !== "")
		.slice(0, MOST_AROUND);
	const under = underneath(target, parts);
	const more = under.length > MOST_UNDER ? `, and ${under.length - MOST_UNDER} more` : "";
	const near = neighbours(target, parts).map(({ side, part }) => `${side} ${partWords(part)}`);
	return [
		around.length === 0 ? "" : `   Inside: ${around.map(partWords).join(", in ")}.`,
		under.length === 0 ? "" : `   Under it: ${under.slice(0, MOST_UNDER).map(partWords).join(", ")}${more}.`,
		near.length === 0 ? "" : `   Nearest: ${near.join(", ")}.`,
	]
		.filter((line) => line !== "")
		.join("\n");
}

/** The parts all of `target` lies in, from the smallest outwards. */
function aroundOf(target: Area, parts: readonly Part[]): Part[] {
	// A part comes after the one around it, so the last one that holds the target is the innermost.
	const innermost = parts.findLast(({ area }) => holds(area, target));
	if (innermost === undefined) return [];
	return [innermost, ...partsAround(innermost, parts)].filter(({ area }) => holds(area, target));
}

/** The parts mostly covered by `target`: the outermost ones with a name, without what is in them. */
function underneath(target: Area, parts: readonly Part[]): Part[] {
	const covered = new Set(
		parts.filter(({ name, area }) => {
			const shared = overlap(area, target);
			return name !== "" && shared.width * shared.height > 0.6 * area.width * area.height;
		}),
	);
	return [...covered].filter((part) => !partsAround(part, parts).some((outer) => covered.has(outer)));
}

/** The parts `part` is in, from the smallest outwards. */
function partsAround(part: Part, parts: readonly Part[]): Part[] {
	const outer = part.within === null ? undefined : parts[part.within];
	return outer === undefined ? [] : [outer, ...partsAround(outer, parts)];
}

type Neighbour = {
	readonly side: string;
	readonly part: Part;
	readonly gap: number;
};

/** How far away, in pixels, a part still says where something is. */
const NEAR = 250;

/**
 * The nearest named part on each side of `target`, the nearest first: it lies above the part below it, and so on. Only
 * those in the same part of the page, as people see it, say where it is.
 */
function neighbours(target: Area, parts: readonly Part[]): Neighbour[] {
	const around = aroundOf(target, parts).find(({ name }) => name !== "");
	const sides = parts
		.filter((part) => part.name !== "" && (around === undefined || partsAround(part, parts).includes(around)))
		.map((part): Neighbour => {
			const { left, top, width, height } = part.area;
			const toRight = left - target.left - target.width;
			const toLeft = target.left - left - width;
			const down = top - target.top - target.height;
			const up = target.top - top - height;
			const along = down > 0 ? "above" : up > 0 ? "below" : undefined;
			const across = toRight > 0 ? "left of" : toLeft > 0 ? "right of" : undefined;
			const side = [along, across].filter((word) => word !== undefined).join(" and ");
			return { side, part, gap: Math.hypot(Math.max(toRight, toLeft, 0), Math.max(down, up, 0)) };
		})
		// Without a gap it is under the mark or around it.
		.filter(({ gap }) => gap > 0 && gap <= NEAR)
		// The smaller part of two as near is the one that says more.
		.sort((one, other) => one.gap - other.gap || size(one.part.area) - size(other.part.area));
	return sides
		.filter(({ side }, index) => sides.findIndex((other) => other.side === side) === index)
		.slice(0, MOST_NEAR);
}

function size({ width, height }: Area): number {
	return width * height;
}

function holds(outer: Area, inner: Area): boolean {
	return (
		outer.left <= inner.left &&
		outer.top <= inner.top &&
		outer.left + outer.width >= inner.left + inner.width &&
		outer.top + outer.height >= inner.top + inner.height
	);
}

function partWords({ name, mark }: Part): string {
	if (mark === "") return name;
	return name === "" ? `\`${mark}\`` : `${name} (\`${mark}\`)`;
}

function areaWords({ left, top, width, height }: Area): string {
	return `X ${Math.round(left)} to ${Math.round(left + width)}, Y ${Math.round(top)} to ${Math.round(top + height)}`;
}

function pointWords({ x, y }: Point): string {
	return `X ${Math.round(x)}, Y ${Math.round(y)}`;
}
