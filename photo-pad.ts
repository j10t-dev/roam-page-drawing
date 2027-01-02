// A photo to draw on with a finger or a mouse: one finger draws, two zoom and move the photo. It needs nothing of Roam,
// so the page a phone opens uses it as well.

import type { Mark, Point } from "./drawing.ts";
import { areaOf, type Drawn, drawnTo, startedMark } from "./marks.ts";
import { canvasOf, fileOf, paintMark } from "./paint.ts";

export const PAD_TOOLS = ["line", "arrow", "words"] as const;
export type PadTool = (typeof PAD_TOOLS)[number];

/** How long a photo's longer side counts as: a mark is as thick on a large photo as on a small one, and fits a finger. */
const LONGER_SIDE = 600;
/** The longest side of a marked photo, in pixels: a phone has no memory for the largest its camera takes. */
const LONGEST_MADE = 4096;
/** The room around the photo, in pixels of the screen: a finger that starts at the very edge means the phone. */
const EDGE = 12;
/** How far two fingers can zoom in. */
const MOST_ZOOM = 8;
/** How far a finger goes, in pixels of the screen, before it draws. */
const LEAST_STROKE = 8;

export type PhotoPad = {
	/** What the next finger draws. */
	readonly use: (tool: PadTool) => void;
	readonly marks: () => readonly Mark[];
	/** Takes back the mark made last. */
	readonly stepBack: () => void;
	/** Puts `text` where the last tap with `words` was, or nothing when it is blank. */
	readonly write: (text: string) => void;
	/** The photo with the marks on it, as a JPEG. */
	readonly marked: () => Promise<Blob>;
	readonly close: () => void;
};

/** Where the photo is on the canvas, in pixels of the screen, and how large one of its own units is there. */
type View = { readonly left: number; readonly top: number; readonly scale: number };

/**
 * Shows `photo` on `canvas`, with `marks` on it. `onChange` gets the marks each time one was made or taken back,
 * `onWords` is called when a spot for words was tapped: `write` then puts them there.
 */
export function photoPad(
	canvas: HTMLCanvasElement,
	photo: HTMLImageElement,
	{
		marks: before,
		onChange,
		onWords,
	}: {
		readonly marks: readonly Mark[];
		readonly onChange: (marks: readonly Mark[]) => void;
		readonly onWords: () => void;
	},
): PhotoPad {
	const ratio = LONGER_SIDE / Math.max(photo.naturalWidth, photo.naturalHeight);
	const ground = { width: photo.naturalWidth * ratio, height: photo.naturalHeight * ratio };
	let marks = before;
	let tool: PadTool = "line";
	let stroke: Drawn | undefined;
	let asked: Point | undefined;
	let view: View = { left: 0, top: 0, scale: 1 };
	/** The fingers on the photo, each where it is on the canvas. */
	const fingers = new Map<number, Point>();
	/** Two fingers were there: the one that stays longer draws nothing. */
	let zooming = false;
	let frame = 0;
	/** The room there was when the photo was last fitted into it, and how large it was then without a zoom. */
	let shape: { readonly width: number; readonly height: number; readonly scale: number } | undefined;

	const change = (next: readonly Mark[]): void => {
		marks = next;
		onChange(marks);
		show();
	};
	const show = (): void => {
		cancelAnimationFrame(frame);
		frame = requestAnimationFrame(() => {
			const pen = canvas.getContext("2d");
			if (pen === null) return;
			const { left, top, scale } = view;
			const dots = canvas.width / canvas.clientWidth;
			pen.setTransform(1, 0, 0, 1, 0, 0);
			pen.clearRect(0, 0, canvas.width, canvas.height);
			pen.setTransform(dots * scale, 0, 0, dots * scale, dots * left, dots * top);
			paintPhoto(pen, photo, ground);
			const shown = stroke === undefined ? marks : [...marks, stroke];
			for (const mark of asked === undefined ? shown : [...shown, startedMark("words", asked)])
				paintMark(pen, mark, ground);
		});
	};
	const fitted = (): View => {
		const scale = Math.min(
			(canvas.clientWidth - 2 * EDGE) / ground.width,
			(canvas.clientHeight - 2 * EDGE) / ground.height,
		);
		return within({ left: 0, top: 0, scale });
	};
	/** `view` with the photo in the middle where it is smaller than the canvas, and without a gap where it is larger. */
	const within = ({ left, top, scale }: View): View => {
		const along = (start: number, room: number, length: number): number =>
			length <= room ? (room - length) / 2 : Math.min(EDGE, Math.max(room - length - EDGE, start));
		return {
			left: along(left, canvas.clientWidth, ground.width * scale),
			top: along(top, canvas.clientHeight, ground.height * scale),
			scale,
		};
	};
	const fit = (): void => {
		canvas.width = Math.round(canvas.clientWidth * devicePixelRatio);
		canvas.height = Math.round(canvas.clientHeight * devicePixelRatio);
		if (canvas.width === 0 || canvas.height === 0) return;
		const next = fitted();
		// Zoomed in, the same part stays in the middle.
		const zoom = shape === undefined ? 1 : view.scale / shape.scale;
		const scale = next.scale * zoom;
		const middle = shape === undefined ? { x: 0, y: 0 } : onPhoto({ x: shape.width / 2, y: shape.height / 2 });
		view = within({
			left: canvas.clientWidth / 2 - middle.x * scale,
			top: canvas.clientHeight / 2 - middle.y * scale,
			scale,
		});
		shape = { width: canvas.clientWidth, height: canvas.clientHeight, scale: next.scale };
		show();
	};

	const placeOf = ({ clientX, clientY }: PointerEvent): Point => {
		const { left, top } = canvas.getBoundingClientRect();
		return { x: clientX - left, y: clientY - top };
	};
	const onPhoto = ({ x, y }: Point): Point => {
		const along = (at: number, length: number): number => Math.round(Math.min(length, Math.max(0, at)) * 10) / 10;
		return {
			x: along((x - view.left) / view.scale, ground.width),
			y: along((y - view.top) / view.scale, ground.height),
		};
	};
	const press = (event: PointerEvent): void => {
		if (event.button !== 0 || fingers.size === 2) return;
		event.preventDefault();
		canvas.setPointerCapture(event.pointerId);
		const place = placeOf(event);
		fingers.set(event.pointerId, place);
		zooming ||= fingers.size === 2;
		stroke = zooming ? undefined : startedMark(tool, onPhoto(place));
		show();
	};
	const move = (event: PointerEvent): void => {
		const was = fingers.get(event.pointerId);
		if (was === undefined) return;
		const place = placeOf(event);
		fingers.set(event.pointerId, place);
		const other = [...fingers].find(([id]) => id !== event.pointerId)?.[1];
		if (other !== undefined) view = zoomed(view, { was, now: place, other });
		else if (stroke !== undefined) {
			// A quick finger is at more places than the page is told of one by one.
			const places = event.getCoalescedEvents?.().map(placeOf) ?? [];
			for (const each of places.length === 0 ? [place] : places) stroke = drawnTo(stroke, onPhoto(each));
		}
		show();
	};
	/** `view` once one of two fingers went from `was` to `now`: what was under each of them still is. */
	const zoomed = (
		{ left, top, scale }: View,
		{ was, now, other }: { readonly was: Point; readonly now: Point; readonly other: Point },
	): View => {
		const apart = (one: Point): number => Math.max(1, Math.hypot(one.x - other.x, one.y - other.y));
		const least = fitted().scale;
		const next = Math.min(MOST_ZOOM * least, Math.max(least, (scale * apart(now)) / apart(was)));
		const grown = next / scale;
		const middle = { x: (was.x + other.x) / 2, y: (was.y + other.y) / 2 };
		return within({
			left: (now.x + other.x) / 2 - (middle.x - left) * grown,
			top: (now.y + other.y) / 2 - (middle.y - top) * grown,
			scale: next,
		});
	};
	const lift = (event: PointerEvent): void => {
		if (!fingers.delete(event.pointerId)) return;
		const ended = event.type === "pointerup" ? stroke : undefined;
		stroke = undefined;
		if (fingers.size === 0) zooming = false;
		show();
		if (ended === undefined) return;
		if (ended.kind === "words") {
			asked = ended.at;
			onWords();
			return;
		}
		const { width, height } = areaOf(ended);
		if (Math.hypot(width, height) * view.scale >= LEAST_STROKE) change([...marks, ended]);
	};

	canvas.style.touchAction = "none";
	// Without this, a browser takes the end of a quick stroke for a page that still scrolls, and the next tap anywhere for
	// the one that stops it: "Undo" or "Done" right after a stroke would do nothing.
	canvas.addEventListener("touchstart", keepFromScrolling, { passive: false });
	canvas.addEventListener("pointerdown", press);
	canvas.addEventListener("pointermove", move);
	canvas.addEventListener("pointerup", lift);
	canvas.addEventListener("pointercancel", lift);
	// Also when the phone is turned, or its keyboard comes.
	const room = new ResizeObserver(fit);
	room.observe(canvas);
	fit();
	return {
		use: (next) => {
			tool = next;
			asked = undefined;
			show();
		},
		marks: () => marks,
		stepBack: () => {
			if (marks.length > 0) change(marks.slice(0, -1));
		},
		write: (text) => {
			const at = asked;
			asked = undefined;
			if (at !== undefined && text.trim() !== "") change([...marks, { kind: "words", at, text: text.trim() }]);
			else show();
		},
		marked: () => {
			const scale = Math.min(1 / ratio, LONGEST_MADE / LONGER_SIDE);
			const pen = canvasOf(Math.round(ground.width * scale), Math.round(ground.height * scale));
			pen.setTransform(scale, 0, 0, scale, 0, 0);
			paintPhoto(pen, photo, ground);
			for (const mark of marks) paintMark(pen, mark, ground);
			return fileOf(pen.canvas, "image/jpeg");
		},
		close: () => {
			cancelAnimationFrame(frame);
			room.disconnect();
			canvas.removeEventListener("touchstart", keepFromScrolling);
			canvas.removeEventListener("pointerdown", press);
			canvas.removeEventListener("pointermove", move);
			canvas.removeEventListener("pointerup", lift);
			canvas.removeEventListener("pointercancel", lift);
		},
	};
}

function keepFromScrolling(event: TouchEvent): void {
	event.preventDefault();
}

/** `bed.png` as `bed (marked).jpg`, also when it was marked before. Of `photos/bed.png`, as a message names it, the file alone. */
export function markedName(name: string): string {
	const file = name.replace(/^.*[\\/]/, "");
	return `${file.replace(/(?: \(marked\))?\.[^.]*$/, "")} (marked).jpg`;
}

/** Paints `photo` as large as `ground`, on white where one shines through. */
function paintPhoto(
	pen: CanvasRenderingContext2D,
	photo: HTMLImageElement,
	{ width, height }: { readonly width: number; readonly height: number },
): void {
	pen.fillStyle = "#ffffff";
	pen.fillRect(0, 0, width, height);
	pen.drawImage(photo, 0, 0, width, height);
}
