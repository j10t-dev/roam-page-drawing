// The drawing over the whole window: the page held still, a little smaller so that nothing covers it, and below it what
// to draw with, the marks so far, the message and where it goes.

import { Button, IconButton, SegmentedControl, TextArea } from "@earendil-works/elanor-react";
import { CloseIcon, CloseSmallIcon, DeleteIcon, useMessages } from "@earendil-works/pi-roam/v1/web";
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
	anchorOf,
	areaBetween,
	clickedThing,
	type Drawing,
	type Drawn,
	drawingMessage,
	drawnTo,
	isBlank,
	listedNotes,
	type Mark,
	MOST_MARKS,
	noteSpot,
	type Point,
	type StillPage,
	sentArea,
	shortPlace,
	startedMark,
} from "./drawing.ts";
import { messages } from "./messages.ts";
import { drawnPicture, paint, paintPointedAt, paintUnsent, pngOf } from "./paint.ts";
import type { Area } from "./part.ts";
import { SendButton } from "./send-button.tsx";
import { SessionChoice } from "./session-choice.tsx";

const TOOLS = ["box", "arrow", "line", "words"] as const;
/** What the pointer draws: a mark, or around the part to send. */
type Tool = (typeof TOOLS)[number] | "part";
const SHOWS = ["aroundMarks", "page", "chosen"] as const;

/** What the pointer is drawing right now. */
type Stroke =
	| { readonly kind: "mark"; readonly mark: Drawn }
	| { readonly kind: "part"; readonly from: Point; readonly to: Point };

/** The drawing on `still`. `onSent` gets the name of the session it went to. */
export function DrawLayer({
	still,
	drawing,
	onChange,
	onClose,
	onThrowAway,
	onSent,
}: {
	readonly still: StillPage;
	readonly drawing: Drawing;
	readonly onChange: (change: Partial<Omit<Drawing, "requestId">>) => void;
	readonly onClose: () => void;
	readonly onThrowAway: () => void;
	readonly onSent: (session: string) => void;
}): ReactNode {
	const { t } = useMessages(messages);
	const dialog = useRef<HTMLDialogElement>(null);
	const canvas = useRef<HTMLCanvasElement>(null);
	const page = usePicture(still.picture);
	const [tool, setTool] = useState<Tool>("box");
	const [stroke, setStroke] = useState<Stroke>();
	const [writing, setWriting] = useState<number>();
	// Where a press began on the screen, and how far it has gone from there at most: a click hardly moves.
	const pressed = useRef({ x: 0, y: 0, furthest: 0 });
	// What a click would take, while a mouse is over it.
	const [pointedAt, setPointedAt] = useState<ReturnType<typeof clickedThing>>();
	const [sending, setSending] = useState(false);
	const sendButton = useRef<HTMLButtonElement>(null);
	const { shows, sentence, session } = drawing;
	// Words left blank are there only while they are being written: a reload may have left some.
	const marks = drawing.marks.filter((mark, index) => index === writing || !isBlank(mark));

	const sent = sentArea({ marks, shows }, still);

	useEffect(() => dialog.current?.showModal(), []);
	useEffect(() => {
		const pen = canvas.current?.getContext("2d");
		if (!pen || page === undefined) return;
		paint(pen, { page, width: still.width, marks: stroke?.kind === "mark" ? [...marks, stroke.mark] : marks });
		// While a mark is drawn, nothing is dimmed under it.
		if (stroke?.kind === "part") paintUnsent(pen, { sent: areaBetween(stroke.from, stroke.to), page: still });
		else if (stroke === undefined) paintUnsent(pen, { sent, page: still });
		if (stroke === undefined && writing === undefined && tool === "box" && pointedAt !== undefined)
			paintPointedAt(pen, { ...pointedAt, page: still });
	});

	const spotOf = (event: PointerEvent<HTMLCanvasElement>): Point => {
		const { left, top, width, height } = event.currentTarget.getBoundingClientRect();
		const along = (at: number, length: number, size: number): number =>
			Math.round(Math.min(1, Math.max(0, at / length)) * size * 10) / 10;
		return {
			x: along(event.clientX - left, width, still.width),
			y: along(event.clientY - top, height, still.height),
		};
	};
	const press = (event: PointerEvent<HTMLCanvasElement>): void => {
		if (sending || event.button !== 0 || !event.isPrimary) return;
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
			setPointedAt(clickedThing(spotOf(event), still.parts));
	};
	const release = (event: PointerEvent<HTMLCanvasElement>): void => {
		if (stroke === undefined || !event.isPrimary) return;
		setStroke(undefined);
		const ended = strokeTo(stroke, spotOf(event));
		if (ended.kind === "part") {
			const area = areaBetween(ended.from, ended.to);
			if (area.width < 4 || area.height < 4) return;
			onChange({ shows: area });
			setTool("box");
			return;
		}
		// A finger rolls more than a mouse slips.
		const isClick = furthestAt(event) < (event.pointerType === "mouse" ? 4 : 10);
		// Blank words from before went when this was pressed.
		const before = marks.filter((mark) => !isBlank(mark));
		const mark =
			ended.mark.kind !== "words" && isClick
				? ended.mark.kind === "box"
					? clickedThing(ended.mark.from, still.parts)
					: undefined
				: ended.mark;
		const open = writing === undefined ? undefined : marks[writing];
		// A click beside a note without a word only closes it, or takes it along to the next thing.
		const isIdle = mark?.kind === "thing" && open?.text.trim() === "";
		if (mark === undefined || (isIdle && open?.kind !== "thing")) {
			setWriting(undefined);
			return;
		}
		const next = isIdle && writing !== undefined ? before.with(writing, mark) : [...before, mark];
		// Each opens its note, right where it is.
		setWriting(isIdle ? writing : next.length - 1);
		onChange({ marks: next });
	};
	const takeBack = (index: number): void => {
		setWriting(undefined);
		onChange({ marks: marks.toSpliced(index, 1) });
	};
	const written = writing === undefined ? undefined : marks[writing];
	return (
		<dialog
			aria-label={t("draw")}
			className={styles.layer}
			data-page-drawing=""
			onCancel={(event) => {
				event.preventDefault();
				if (writing !== undefined) setWriting(undefined);
				else if (!sending) onClose();
			}}
			ref={dialog}
		>
			<div className={styles.stage}>
				<canvas
					aria-label={t("heldPage")}
					className={styles.page}
					height={page?.naturalHeight ?? still.height}
					onPointerCancel={(event) => event.isPrimary && setStroke(undefined)}
					onPointerDown={press}
					onPointerLeave={() => setPointedAt(undefined)}
					onPointerMove={move}
					onPointerUp={release}
					ref={canvas}
					role="img"
					width={page?.naturalWidth ?? still.width}
				/>
				{written === undefined || writing === undefined ? null : (
					<NoteBox
						canvas={canvas}
						// Each opens with the cursor in it, also one that went along to another thing.
						key={`${writing} ${anchorOf(written).left} ${anchorOf(written).top}`}
						mark={written}
						number={writing + 1}
						onKeep={() => setWriting(undefined)}
						onTakeBack={() => takeBack(writing)}
						onWrite={(text) => onChange({ marks: marks.with(writing, { ...written, text }) })}
						page={still}
					/>
				)}
			</div>
			<div className={styles.panel}>
				<div className={styles.row}>
					<SegmentedControl.Root
						aria-label={t("tools")}
						density="compact"
						disabled={sending}
						onValueChange={([next]) => setTool(TOOLS.find((known) => known === next) ?? tool)}
						value={tool === "part" ? [] : [tool]}
					>
						{TOOLS.map((each) => (
							<SegmentedControl.Item key={each} value={each}>
								{t(each)}
							</SegmentedControl.Item>
						))}
					</SegmentedControl.Root>
					<span className={styles.gap} />
					<SegmentedControl.Root
						aria-label={t("shows")}
						className={styles.shows}
						density="compact"
						disabled={sending}
						onValueChange={([next]) => {
							setTool(next === "chosen" ? "part" : "box");
							if (next === "page") onChange({ shows: "page" });
							if (next === "aroundMarks") onChange({ shows: "marks" });
						}}
						value={[
							tool === "part" || typeof shows === "object"
								? "chosen"
								: shows === "page"
									? "page"
									: "aroundMarks",
						]}
					>
						{SHOWS.map((each) => (
							<SegmentedControl.Item key={each} value={each}>
								{t(each)}
							</SegmentedControl.Item>
						))}
					</SegmentedControl.Root>
					<IconButton
						aria-label={t("throwAway")}
						density="compact"
						disabled={sending}
						hierarchy="tertiary"
						onClick={onThrowAway}
						title={t("throwAway")}
					>
						<DeleteIcon />
					</IconButton>
					<IconButton
						aria-label={t("close")}
						density="compact"
						disabled={sending}
						hierarchy="tertiary"
						onClick={onClose}
						title={t("close")}
					>
						<CloseIcon />
					</IconButton>
				</div>
				{tool === "part" || marks.length === 0 ? (
					<span className={styles.marks}>{t(tool === "part" ? "choosePart" : "drawHint")}</span>
				) : (
					<ul aria-label={t("marks")} className={styles.marks}>
						{marks.map((mark, index) => (
							// A mark is told apart by its number alone: two may be alike.
							// biome-ignore lint/suspicious/noArrayIndexKey: the number is what the row shows and takes back.
							<li className={styles.mark} key={index}>
								<button
									disabled={sending}
									onClick={() => setWriting(index)}
									title={t("writeOn", index + 1)}
									type="button"
								>
									{t("mark", index + 1, t(mark.kind), mark.text.trim() || shortPlace(mark, still.parts))}
								</button>
								<IconButton
									aria-label={t("takeBack", index + 1)}
									density="compact"
									disabled={sending}
									hierarchy="tertiary"
									onClick={() => takeBack(index)}
									title={t("takeBack", index + 1)}
								>
									<CloseSmallIcon />
								</IconButton>
							</li>
						))}
					</ul>
				)}
				<div className={`${styles.row} ${styles.writing}`}>
					{page === undefined ? null : <Preview marks={marks} page={page} sent={sent} width={still.width} />}
					<TextArea
						aria-label={t("sentence")}
						className={styles.text}
						key="sentence"
						maxLength={4000}
						onKeyDown={(event) => isEnter(event) && sendButton.current?.click()}
						onValueChange={(next: string) => onChange({ sentence: next })}
						placeholder={t("sentenceHint")}
						readOnly={sending}
						rows={2}
						value={sentence}
					/>
					<SessionChoice disabled={sending} onChoose={(next) => onChange({ session: next })} session={session} />
					{session === null || page === undefined ? (
						<Button density="compact" disabled>
							{t("send")}
						</Button>
					) : (
						<SendButton
							button={sendButton}
							key={session}
							details={() => drawingMessage({ marks, shows }, still)}
							notes={listedNotes(marks, still.parts)}
							sentence={sentence}
							onSending={setSending}
							onSent={onSent}
							picture={() => pngOf(drawnPicture(page, { width: still.width, marks, sent }))}
							requestId={drawing.requestId}
							session={session}
						/>
					)}
				</div>
			</div>
		</dialog>
	);
}

function strokeTo(stroke: Stroke, to: Point): Stroke {
	return stroke.kind === "part" ? { ...stroke, to } : { kind: "mark", mark: drawnTo(stroke.mark, to) };
}

/** Whether `event` is the Enter that sends or keeps: not one with Shift, nor one that ends a word being composed. */
function isEnter(event: KeyboardEvent): boolean {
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
	readonly page: StillPage;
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

/** The picture that is sent, small. */
function Preview({
	page,
	width,
	marks,
	sent,
}: {
	readonly page: HTMLImageElement;
	readonly width: number;
	readonly marks: readonly Mark[];
	readonly sent: Area;
}): ReactNode {
	const { t } = useMessages(messages);
	const canvas = useRef<HTMLCanvasElement>(null);
	const scale = page.naturalWidth / width;
	useEffect(() => {
		const pen = canvas.current?.getContext("2d");
		pen?.drawImage(drawnPicture(page, { width, marks, sent }), 0, 0);
	});
	return (
		<canvas
			aria-label={t("preview")}
			className={styles.preview}
			height={Math.ceil(sent.height * scale)}
			ref={canvas}
			role="img"
			title={t("preview")}
			width={Math.ceil(sent.width * scale)}
		/>
	);
}

/** The picture at `address`, once it can be drawn. */
function usePicture(address: string): HTMLImageElement | undefined {
	const [picture, setPicture] = useState<HTMLImageElement>();
	useEffect(() => {
		let wanted = true;
		const image = new Image();
		image.src = address;
		void image.decode().then(() => {
			if (wanted) setPicture(image);
		});
		return () => {
			wanted = false;
		};
	}, [address]);
	return picture;
}
