// The page held still, to draw on: the marks on it, each with a note written right at it, and the list of them.

import { Button, IconButton, TextArea } from "@earendil-works/elanor-react";
import { CloseSmallIcon, useMessages } from "@earendil-works/pi-roam/v1/web";
import {
	type KeyboardEvent,
	type PointerEvent,
	type ReactNode,
	type RefObject,
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
} from "react";
import styles from "./draw-layer.module.css";
import {
	clickedThing,
	isSameThing,
	type Mark,
	MOST_MARKS,
	type Point,
	type StillPage,
	shortPlace,
	widerThing,
} from "./drawing.ts";
import { type HeldCopy, HeldCopyView } from "./held-copy.tsx";
import { anchorOf, areaBetween, type Drawn, drawnTo, isBlank, noteSpot, startedMark } from "./marks.ts";
import { messages } from "./messages.ts";
import { paint, paintPointedAt, paintUnsent } from "./paint.ts";
import type { Area } from "./part.ts";

/** What the pointer draws: a mark, or around the part to send. */
export type Tool = Drawn["kind"] | "part";

/** What is drawn on: its size on its own scale, and what is where on it. */
export type Ground = Pick<StillPage, "width" | "height" | "parts">;

/** What the pointer is drawing right now. */
type Stroke =
	| { readonly kind: "mark"; readonly mark: Drawn }
	| { readonly kind: "part"; readonly from: Point; readonly to: Point };

/**
 * `picture` with `marks` on it, to draw more with `tool`; until it is there, `copy` in its place. The note on the one numbered `writing` is open. What lies
 * outside `sent` is dimmed.
 */
export function PictureStage({
	label,
	ground,
	picture,
	size,
	copy,
	marks,
	writing,
	tool,
	sent,
	disabled,
	onMarks,
	onWriting,
	onPart,
}: {
	readonly label: string;
	readonly ground: Ground;
	readonly picture: HTMLCanvasElement | undefined;
	/** How large the picture is or will be. */
	readonly size: { readonly width: number; readonly height: number };
	readonly copy: HeldCopy | undefined;
	readonly marks: readonly Mark[];
	readonly writing: number | undefined;
	readonly tool: Tool;
	readonly sent: Area;
	readonly disabled: boolean;
	readonly onMarks: (marks: Mark[]) => void;
	readonly onWriting: (index: number | undefined) => void;
	readonly onPart: (area: Area) => void;
}): ReactNode {
	const canvas = useRef<HTMLCanvasElement>(null);
	const [stroke, setStroke] = useState<Stroke>();
	// Where a press began on the screen, and how far it has gone from there at most: a click hardly moves.
	const pressed = useRef({ x: 0, y: 0, furthest: 0 });
	// What a click would take, while a mouse is over it.
	const [pointedAt, setPointedAt] = useState<ReturnType<typeof clickedThing>>();

	useEffect(() => {
		const pen = canvas.current?.getContext("2d");
		if (!pen || (picture === undefined && copy === undefined)) return;
		paint(pen, {
			page: picture,
			width: ground.width,
			marks: stroke?.kind === "mark" ? [...marks, stroke.mark] : marks,
		});
		// While a mark is drawn, nothing is dimmed under it.
		if (stroke?.kind === "part") paintUnsent(pen, { sent: areaBetween(stroke.from, stroke.to), page: ground });
		else if (stroke === undefined) paintUnsent(pen, { sent, page: ground });
		if (stroke === undefined && writing === undefined && tool === "box" && pointedAt !== undefined)
			paintPointedAt(pen, { ...pointedAt, page: ground });
	});

	const spotOf = (event: PointerEvent<HTMLCanvasElement>): Point => {
		const { left, top, width, height } = event.currentTarget.getBoundingClientRect();
		const along = (at: number, length: number, size: number): number =>
			Math.round(Math.min(1, Math.max(0, at / length)) * size * 10) / 10;
		return {
			x: along(event.clientX - left, width, ground.width),
			y: along(event.clientY - top, height, ground.height),
		};
	};
	const press = (event: PointerEvent<HTMLCanvasElement>): void => {
		if (disabled || event.button !== 0 || !event.isPrimary) return;
		event.currentTarget.setPointerCapture(event.pointerId);
		pressed.current = { x: event.clientX, y: event.clientY, furthest: 0 };
		const at = spotOf(event);
		if (tool === "part") setStroke({ kind: "part", from: at, to: at });
		else if (marks.length < MOST_MARKS) setStroke({ kind: "mark", mark: startedMark(tool, at) });
	};
	/** How far the press has gone from where it began, at most, once it is at `event`. */
	const furthestAt = (event: PointerEvent<HTMLCanvasElement>): number => {
		const { x, y, furthest } = pressed.current;
		pressed.current.furthest = Math.max(furthest, Math.hypot(event.clientX - x, event.clientY - y));
		return pressed.current.furthest;
	};
	const move = (event: PointerEvent<HTMLCanvasElement>): void => {
		if (stroke !== undefined && event.isPrimary) {
			furthestAt(event);
			setStroke(strokeTo(stroke, spotOf(event)));
		} else if (stroke === undefined && event.pointerType === "mouse")
			setPointedAt(clickedThing(spotOf(event), ground.parts));
	};
	/** Whether `event` is where `spot` was clicked, as nearly as a hand hits the same spot again. */
	const isOn = (spot: Point, event: PointerEvent<HTMLCanvasElement>): boolean => {
		const { x, y } = spotOf(event);
		const shrunk = event.currentTarget.getBoundingClientRect().width / ground.width;
		return Math.hypot(x - spot.x, y - spot.y) * shrunk <= (event.pointerType === "mouse" ? 6 : 24);
	};
	const release = (event: PointerEvent<HTMLCanvasElement>): void => {
		if (stroke === undefined || !event.isPrimary) return;
		setStroke(undefined);
		const ended = strokeTo(stroke, spotOf(event));
		if (ended.kind === "part") {
			const area = areaBetween(ended.from, ended.to);
			if (area.width < 4 || area.height < 4) return;
			onPart(area);
			return;
		}
		// A finger rolls more than a mouse slips.
		const isClick = furthestAt(event) < (event.pointerType === "mouse" ? 4 : 10);
		// Blank words from before went when this was pressed.
		const before = marks.filter((mark) => !isBlank(mark));
		const at = ended.mark.kind === "box" && isClick ? ended.mark.from : undefined;
		const again =
			at === undefined
				? -1
				: before.findLastIndex(
						(mark) => mark.kind === "thing" && isOn(mark.at, event) && isSameThing(mark, at, ground.parts),
					);
		const clicked = before[again];
		if (clicked?.kind === "thing") {
			// A note that was kept opens as it is. Once it is open, another click takes more around its thing.
			if (again === writing) onMarks(before.with(again, widerThing(clicked, ground.parts)));
			else onWriting(again);
			return;
		}
		const mark =
			ended.mark.kind !== "words" && isClick
				? ended.mark.kind === "box"
					? clickedThing(ended.mark.from, ground.parts)
					: undefined
				: ended.mark;
		const open = writing === undefined ? undefined : marks[writing];
		// A click beside a note without a word only closes it, or takes it along to the next thing.
		const isIdle = mark?.kind === "thing" && open?.text.trim() === "";
		if (mark === undefined || (isIdle && open?.kind !== "thing")) {
			onWriting(undefined);
			return;
		}
		const next = isIdle && writing !== undefined ? before.with(writing, mark) : [...before, mark];
		// Each opens its note, right where it is.
		onWriting(isIdle ? writing : next.length - 1);
		onMarks(next);
	};
	const written = writing === undefined ? undefined : marks[writing];
	return (
		<div className={styles.stage}>
			<canvas
				aria-label={label}
				className={styles.page}
				height={size.height}
				// An open note keeps the cursor while its thing is clicked again.
				onMouseDown={(event) => event.preventDefault()}
				onPointerCancel={(event) => event.isPrimary && setStroke(undefined)}
				onPointerDown={press}
				onPointerLeave={() => setPointedAt(undefined)}
				onPointerMove={move}
				onPointerUp={release}
				ref={canvas}
				role="img"
				width={size.width}
			/>
			{/* After the canvas, which it measures as it comes; it lies under it all the same. */}
			{picture === undefined && copy !== undefined ? <HeldCopyView canvas={canvas} copy={copy} /> : null}
			{written === undefined || writing === undefined ? null : (
				<NoteBox
					canvas={canvas}
					// Each opens with the cursor in it, also one that went along to another thing.
					key={`${writing} ${written.kind === "thing" ? `${written.at.x} ${written.at.y}` : ""}`}
					mark={written}
					number={writing + 1}
					onKeep={() => onWriting(undefined)}
					onTakeBack={() => {
						onWriting(undefined);
						onMarks(marks.toSpliced(writing, 1));
					}}
					onWrite={(text) => onMarks(marks.with(writing, { ...written, text }))}
					page={ground}
				/>
			)}
		</div>
	);
}

function strokeTo(stroke: Stroke, to: Point): Stroke {
	return stroke.kind === "part" ? { ...stroke, to } : { kind: "mark", mark: drawnTo(stroke.mark, to) };
}

/** The marks in one line: press one to write on it, or take it back. */
export function MarkList({
	marks,
	ground,
	disabled,
	onMarks,
	onWriting,
}: {
	readonly marks: readonly Mark[];
	readonly ground: Ground;
	readonly disabled: boolean;
	readonly onMarks: (marks: Mark[]) => void;
	readonly onWriting: (index: number | undefined) => void;
}): ReactNode {
	const { t } = useMessages(messages);
	return (
		<ul aria-label={t("marks")} className={styles.marks}>
			{marks.map((mark, index) => (
				// A mark is told apart by its number alone: two may be alike.
				// biome-ignore lint/suspicious/noArrayIndexKey: the number is what the row shows and takes back.
				<li className={styles.mark} key={index}>
					<button
						disabled={disabled}
						onClick={() => onWriting(index)}
						title={t("writeOn", index + 1)}
						type="button"
					>
						{t("mark", index + 1, t(mark.kind), mark.text.trim() || shortPlace(mark, ground.parts))}
					</button>
					<IconButton
						aria-label={t("takeBack", index + 1)}
						density="compact"
						disabled={disabled}
						hierarchy="tertiary"
						onClick={() => {
							onWriting(undefined);
							onMarks(marks.toSpliced(index, 1));
						}}
						title={t("takeBack", index + 1)}
					>
						<CloseSmallIcon />
					</IconButton>
				</li>
			))}
		</ul>
	);
}

/** Whether `event` is the Enter that sends or keeps: not one with Shift, nor one that ends a word being composed. */
export function isEnter(event: KeyboardEvent): boolean {
	if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return false;
	event.preventDefault();
	return true;
}

/** The note on `mark`, written right at it. Enter keeps it and sends nothing. */
function NoteBox({
	canvas,
	page,
	mark,
	number,
	onWrite,
	onKeep,
	onTakeBack,
}: {
	readonly canvas: RefObject<HTMLCanvasElement | null>;
	readonly page: Ground;
	readonly mark: Mark;
	readonly number: number;
	readonly onWrite: (text: string) => void;
	readonly onKeep: () => void;
	readonly onTakeBack: () => void;
}): ReactNode {
	const { t } = useMessages(messages);
	const box = useRef<HTMLDivElement>(null);
	const spot = noteSpot(mark, page);
	useLayoutEffect(() => {
		const place = (): void => {
			const held = canvas.current;
			const stage = held?.parentElement;
			if (!held || !stage || box.current === null) return;
			const scale = held.offsetWidth / page.width;
			// As near as it fits: under the note's own place on the picture, or above the mark.
			const below = held.offsetTop + spot.y * scale + NOTE_GAP;
			const fits = below + box.current.offsetHeight <= stage.offsetHeight;
			const above = held.offsetTop + anchorOf(mark).top * scale - box.current.offsetHeight - NOTE_GAP;
			const left = Math.min(held.offsetLeft + spot.x * scale, stage.offsetWidth - box.current.offsetWidth);
			box.current.style.left = `${Math.max(0, left)}px`;
			box.current.style.top = `${Math.max(0, fits ? below : above)}px`;
		};
		place();
		addEventListener("resize", place);
		return () => removeEventListener("resize", place);
	});
	return (
		<div className={styles.note} ref={box}>
			<TextArea
				aria-label={t("noteLabel", number)}
				// Opened by drawing the mark, to write about it.
				autoFocus
				// It opens anew when its thing grows: what is written by then goes on at its end.
				onFocus={({ currentTarget }) => currentTarget.setSelectionRange(mark.text.length, mark.text.length)}
				maxLength={500}
				onKeyDown={(event) => isEnter(event) && onKeep()}
				onValueChange={onWrite}
				placeholder={t("noteHint")}
				rows={2}
				value={mark.text}
			/>
			<div className={styles.row}>
				<Button density="compact" hierarchy="tertiary" onClick={onTakeBack}>
					{t("takeBack", number)}
				</Button>
				<span className={styles.gap} />
				<Button density="compact" hierarchy="secondary" onClick={onKeep}>
					{t("keep")}
				</Button>
			</div>
		</div>
	);
}

/** Between a mark's note on the picture and the box it is written in. */
const NOTE_GAP = 34;
