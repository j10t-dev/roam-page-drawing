// A drawing on a page that was held still: its marks, and the words an agent reads about them.

import { arr, int, lit, nullable, num, obj, SessionId, type Static, str, union } from "@earendil-works/pi-roam/v1";
import type { SentNotes } from "./contract.ts";
import type { DrawnAt } from "./contract.web.ts";
import { areaBetween, areaOf, LARGE, placedNotes, type WidthOf } from "./marks.ts";
import { holds, isContainer, isControl, isLine, overlap } from "./page-parts.ts";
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
/** A still page as it can be drawn on before its picture is there. */
export type StillGround = Omit<StillPage, "picture">;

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

type Thing = Extract<Mark, { readonly kind: "thing" }>;

/**
 * The thing on the page a click at `at` means: the button, choice or line there, else the smallest thing. In the free
 * room of something large, it is the spot alone.
 */
export function clickedThing(at: Point, parts: readonly Part[]): Thing | undefined {
	const spot = areaBetween(at, at);
	const around = aroundOf(spot, parts);
	const control = around.find(isControl);
	const line = around.find((part) => isLine(part) && part.area.height <= LARGE);
	// A link that is most of its line is how the line is opened, and the line is what people see.
	const isLineItself =
		control?.name.startsWith("link ") === true &&
		line !== undefined &&
		control.area.width > 0.6 * line.area.width &&
		size(line.area) > 1.1 * size(control.area);
	const thing = isLineItself ? line : (control ?? line ?? around[0]);
	if (thing === undefined) return undefined;
	const isSpot = isContainer(thing) && thing.area.height > LARGE;
	const name = isSpot ? partOf(around) : thing.name || partOf(around);
	return { kind: "thing", at, area: isSpot ? spot : thing.area, name, text: "" };
}

/**
 * `marks`, drawn while only `before` was known of what the page shows where, now that `after` is: a click on a widget
 * means the thing in it.
 */
export function marksAmong(
	after: readonly Part[],
	{ marks, before }: { readonly marks: readonly Mark[]; readonly before: readonly Part[] },
): Mark[] {
	return marks.map((mark) => {
		if (mark.kind !== "thing") return mark;
		const [first, now] = [clickedThing(mark.at, before), clickedThing(mark.at, after)];
		if (first === undefined || now === undefined) return mark;
		// One that was clicked again has more around it already.
		const isFirst = first.name === mark.name && holds(first.area, mark.area) && holds(mark.area, first.area);
		return isFirst ? { ...now, text: mark.text } : mark;
	});
}

/** Whether a click at `at` means the same as the one that took `thing`. In free room there is only the spot to go by. */
export function isSameThing(thing: Thing, at: Point, parts: readonly Part[]): boolean {
	const [first, now] = [clickedThing(thing.at, parts), clickedThing(at, parts)];
	if (first === undefined || now === undefined || first.name !== now.name) return false;
	return size(first.area) === 0 || (holds(first.area, now.area) && holds(now.area, first.area));
}

/** How much larger a thing is than the one before when another click takes it: less would look as if nothing happened. */
const CLEARLY_LARGER = 1.5;

/** What another click on the same spot means: the next larger thing around `thing`, or after the largest the first one. */
export function widerThing(thing: Thing, parts: readonly Part[]): Thing {
	const around = aroundOf(areaBetween(thing.at, thing.at), parts);
	const next = around.findIndex(
		({ area }) => holds(area, thing.area) && size(area) > CLEARLY_LARGER * size(thing.area),
	);
	const wider = around[next];
	if (wider === undefined) return { ...(clickedThing(thing.at, parts) ?? thing), text: thing.text };
	// Of several as good as equal, the one with a name people see.
	const named = around.slice(next).find(({ name, area }) => name !== "" && size(area) <= 1.1 * size(wider.area));
	return { ...thing, area: (named ?? wider).area, name: named?.name ?? partOf(around.slice(next)) };
}

function partOf(around: readonly Part[]): string {
	const named = around.find(({ name }) => name !== "");
	return named === undefined ? "part of the page" : `part of ${named.name}`;
}

/** How much of the page is shown around the marks, so that an agent sees where they are. */
const ROOM = 160;
/** What a mark's line, and the number beside it, take up around it. */
const LINE_ROOM = 12;
/** For where nothing measures text, as in a test: wider than most letters are. */
const roughWidth: WidthOf = (text) => 9 * text.length;

/** The part of `page` the picture shows. No mark is ever left out of it, nor a note as `widthOf` makes it. */
export function sentArea(
	{ marks, shows }: Pick<Drawing, "marks" | "shows">,
	page: Pick<StillPage, "width" | "height">,
	widthOf: WidthOf = roughWidth,
): Area {
	const all = { left: 0, top: 0, width: page.width, height: page.height };
	if (shows === "page" || (shows === "marks" && marks.length === 0)) return all;
	const room = shows === "marks" ? ROOM : LINE_ROOM;
	const notes = placedNotes(marks, page, widthOf).flatMap((note) => note?.box ?? []);
	const drawn = [...marks.map(areaOf), ...notes].map(({ left, top, width, height }) => ({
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

/**
 * What the agent reads with the picture, after the person's own words: the page and each mark with what is under it, as
 * the page names it and as `drawnAt` says what a canvas shows there.
 */
export function drawingMessage(
	{ marks, shows }: Pick<Drawing, "marks" | "shows">,
	{ address, width, height, parts }: Omit<StillPage, "id" | "picture">,
	{ widthOf, drawnAt = () => [] }: { readonly widthOf?: WidthOf; readonly drawnAt?: DrawnAt } = {},
): string {
	const sent = sentArea({ marks, shows }, { width, height }, widthOf);
	const isWhole = sent.width === width && sent.height === height;
	// What is open on a page is in the address too: a file's path, in the piece that starts with this.
	const shownAddress = isWhole ? address : (address.split("/-/")[0] ?? "");
	const lines = marks.map((mark, index) => {
		const target = targetOf(mark);
		const note = mark.kind === "words" || mark.text.trim() === "" ? "" : `${mark.text.trim()}\n   `;
		return `${index + 1}. ${note}${markWords(mark)}\n${drawnWords(mark, drawnAt(target))}${placeWords(target, withoutUnseen(parts, { sent, target }))}`;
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

/** The line that says what a canvas shows under a mark. */
function drawnWords({ kind }: Mark, drawn: readonly string[]): string {
	if (drawn.length === 0) return "";
	// It may go round a thing or across it.
	const where = kind === "line" ? "Drawn in the box around the line" : "Drawn there";
	return `   ${where}${drawn.length === 1 ? "" : ", the most covered first"}: ${drawn.join("; ")}.\n`;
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
	const around = aroundOf(target, parts).find((part) => part.name !== "" && isContainer(part) && !isLine(part));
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
