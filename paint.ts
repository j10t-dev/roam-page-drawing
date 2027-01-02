// Paints a drawing: the still page, the marks with their numbers, and what was cut off. The same for the screen and for
// the picture that is sent, so that a person sees exactly what goes.

import type { Mark, Point } from "./drawing.ts";
import {
	areaBetween,
	type Note,
	NUMBER_SIZE,
	noteLines,
	noteSpot,
	numberSpot,
	placedNotes,
	WORDS_ROOM,
} from "./marks.ts";
import type { Area } from "./part.ts";

/** Told from Roam's own colours, light and dark, by its hue and its white edge. */
const INK = "#e6007a";
const EDGE = "#ffffff";

/** Paints `page`, `width` wide on the page's own scale, with `marks` on it; the marks alone without a `page`. */
export function paint(
	pen: CanvasRenderingContext2D,
	{
		page,
		width,
		marks,
	}: { readonly page: CanvasImageSource | undefined; readonly width: number; readonly marks: readonly Mark[] },
): void {
	const { canvas } = pen;
	pen.setTransform(1, 0, 0, 1, 0, 0);
	if (page === undefined) pen.clearRect(0, 0, canvas.width, canvas.height);
	else pen.drawImage(page, 0, 0, canvas.width, canvas.height);
	const scale = canvas.width / width;
	pen.setTransform(scale, 0, 0, scale, 0, 0);
	// The lines of all marks, then all notes, then all numbers: what is read lies on top.
	for (const mark of marks) paintLines(pen, mark);
	const notes = placedNotes(marks, { width, height: Math.round(canvas.height / scale) }, widthOfWords);
	for (const [index, mark] of marks.entries()) {
		const note = notes[index];
		if (note?.isMoved) paintTie(pen, numberSpot(mark), note);
	}
	for (const note of notes) if (note !== undefined) paintBox(pen, note.lines, note.box);
	for (const [index, mark] of marks.entries()) paintNumber(pen, mark, index + 1);
}

/** Paints `mark` and its words on `page`, on the page's own scale. For a photo, where marks have no numbers. */
export function paintMark(
	pen: CanvasRenderingContext2D,
	mark: Mark,
	page: { readonly width: number; readonly height: number },
): void {
	paintLines(pen, mark);
	const note = mark.text.trim() === "" && mark.kind === "words" ? "…" : mark.text.trim();
	if (note !== "") paintWords(pen, note, noteSpot(mark, page), page.width);
}

/** Dims all of `page` but `sent`, and rules it off. After `paint`, so on the page's own scale. */
export function paintUnsent(
	pen: CanvasRenderingContext2D,
	{ sent, page }: { readonly sent: Area; readonly page: { readonly width: number; readonly height: number } },
): void {
	const all = new Path2D();
	all.rect(0, 0, page.width, page.height);
	all.rect(sent.left, sent.top, sent.width, sent.height);
	pen.fillStyle = "rgb(0 0 0 / 45%)";
	pen.fill(all, "evenodd");
	pen.strokeStyle = EDGE;
	pen.lineWidth = 2;
	pen.setLineDash([8, 6]);
	pen.strokeRect(sent.left, sent.top, sent.width, sent.height);
	pen.setLineDash([]);
}

/** Shows what a click would take: `area` lit up, with its `name` on it. After `paint`, so on the page's own scale. */
export function paintPointedAt(
	pen: CanvasRenderingContext2D,
	{ area, name, page }: { readonly area: Area; readonly name: string; readonly page: { readonly width: number } },
): void {
	pen.fillStyle = `${INK}26`;
	pen.fillRect(area.left, area.top, area.width, area.height);
	pen.strokeStyle = INK;
	pen.lineWidth = 2;
	pen.strokeRect(area.left, area.top, area.width, area.height);
	// Clear of a mouse on a mere spot.
	const above = area.top - LINE_HEIGHT - (area.width === 0 ? 18 : 12);
	paintWords(pen, name, { x: area.left, y: above >= 0 ? above : area.top + 4 }, page.width);
}

/** The picture that is sent: `page`, `width` wide on its own scale, with `marks` on it, cut to `sent`. */
export function drawnPicture(
	page: HTMLCanvasElement,
	{ width, marks, sent }: { readonly width: number; readonly marks: readonly Mark[]; readonly sent: Area },
): HTMLCanvasElement {
	const scale = page.width / width;
	const whole = canvasOf(page.width, page.height);
	paint(whole, { page, width, marks });
	const cut = canvasOf(Math.ceil(sent.width * scale), Math.ceil(sent.height * scale));
	cut.drawImage(whole.canvas, -sent.left * scale, -sent.top * scale);
	return cut.canvas;
}

export function canvasOf(width: number, height: number): CanvasRenderingContext2D {
	const canvas = Object.assign(document.createElement("canvas"), { width, height });
	const pen = canvas.getContext("2d");
	if (pen === null) throw new Error("This browser gave no canvas to draw on.");
	return pen;
}

/** `canvas` as a file: a page's small letters stay sharp in a PNG, and a photo stays small as a JPEG. */
export async function fileOf(canvas: HTMLCanvasElement, type: "image/png" | "image/jpeg"): Promise<Blob> {
	const file = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, 0.92));
	if (file === null) throw new Error("This browser made no picture of the drawing.");
	return file;
}

function paintLines(pen: CanvasRenderingContext2D, mark: Mark): void {
	pen.lineCap = "round";
	pen.lineJoin = "round";
	if (mark.kind !== "words") stroke(pen, linesOf(mark));
}

/** A thin dashed line from a number to its note, which had to move away from it: not one a person drew. */
function paintTie(pen: CanvasRenderingContext2D, from: Point, { box }: Note): void {
	const path = new Path2D();
	path.moveTo(from.x, from.y);
	path.lineTo(
		Math.max(box.left, Math.min(from.x, box.left + box.width)),
		Math.max(box.top, Math.min(from.y, box.top + box.height)),
	);
	pen.lineCap = "butt";
	pen.strokeStyle = EDGE;
	pen.lineWidth = 3;
	pen.stroke(path);
	pen.strokeStyle = INK;
	pen.lineWidth = 2;
	pen.setLineDash([4, 4]);
	pen.stroke(path);
	pen.setLineDash([]);
}

/** Strokes `path` with a white edge, so that it shows on any page. */
function stroke(pen: CanvasRenderingContext2D, path: Path2D): void {
	pen.strokeStyle = EDGE;
	pen.lineWidth = 6;
	pen.stroke(path);
	pen.strokeStyle = INK;
	pen.lineWidth = 3;
	pen.stroke(path);
}

/** The lines of `mark`. */
function linesOf(mark: Exclude<Mark, { readonly kind: "words" }>): Path2D {
	const path = new Path2D();
	switch (mark.kind) {
		case "thing":
			path.rect(mark.area.left, mark.area.top, mark.area.width, mark.area.height);
			return path;
		case "box": {
			const { left, top, width, height } = areaBetween(mark.from, mark.to);
			path.rect(left, top, width, height);
			return path;
		}
		case "arrow": {
			const { from, to } = mark;
			const turn = Math.atan2(to.y - from.y, to.x - from.x);
			const barb = Math.min(16, Math.hypot(to.x - from.x, to.y - from.y));
			path.moveTo(from.x, from.y);
			path.lineTo(to.x, to.y);
			for (const side of [-1, 1]) {
				path.moveTo(to.x, to.y);
				path.lineTo(to.x - barb * Math.cos(turn + side * 0.5), to.y - barb * Math.sin(turn + side * 0.5));
			}
			return path;
		}
		case "line":
			for (const { x, y } of mark.points) path.lineTo(x, y);
			return path;
	}
}

const LINE_HEIGHT = WORDS_ROOM.line;

let measure: CanvasRenderingContext2D | undefined;

/** How wide `text` is as `paint` writes it, on the page's own scale. */
export function widthOfWords(text: string): number {
	measure ??= canvasOf(1, 1);
	measure.font = wordsFont();
	return measure.measureText(text).width;
}

function wordsFont(): string {
	return `600 15px ${getComputedStyle(document.body).fontFamily}`;
}

/** `text` in a box whose top left corner is at `at`, or further left where the page ends, broken into lines. */
function paintWords(pen: CanvasRenderingContext2D, text: string, at: Point, pageWidth: number): void {
	const lines = noteLines(text, widthOfWords);
	const width = Math.max(...lines.map(widthOfWords)) + 16;
	const left = Math.max(0, Math.min(at.x, pageWidth - width - 2));
	paintBox(pen, lines, { left, top: at.y, width, height: lines.length * LINE_HEIGHT + 10 });
}

function paintBox(pen: CanvasRenderingContext2D, lines: readonly string[], { left, top, width, height }: Area): void {
	pen.font = wordsFont();
	const box = new Path2D();
	box.roundRect(left, top, width, height, 4);
	pen.strokeStyle = EDGE;
	pen.lineWidth = 3;
	pen.stroke(box);
	pen.fillStyle = INK;
	pen.fill(box);
	pen.fillStyle = EDGE;
	pen.textAlign = "left";
	pen.textBaseline = "middle";
	for (const [index, line] of lines.entries()) pen.fillText(line, left + 8, top + 5 + (index + 0.5) * LINE_HEIGHT);
}

/** The number of `mark` in its dot. */
function paintNumber(pen: CanvasRenderingContext2D, mark: Mark, number: number): void {
	const { x, y } = numberSpot(mark);
	const dot = new Path2D();
	dot.arc(x, y, NUMBER_SIZE, 0, 2 * Math.PI);
	pen.fillStyle = EDGE;
	pen.fill(dot);
	pen.strokeStyle = INK;
	pen.lineWidth = 2;
	pen.stroke(dot);
	pen.font = "700 12px sans-serif";
	pen.fillStyle = INK;
	pen.textAlign = "center";
	pen.textBaseline = "middle";
	pen.fillText(String(number), x, y + 0.5);
}
