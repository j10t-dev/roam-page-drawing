// The drawing over the whole window: the page held still, a little smaller so that nothing covers it, and below it what
// to draw with, the marks so far, the message and where it goes.

import { Button, IconButton, SegmentedControl, TextArea } from "@earendil-works/elanor-react";
import { CloseIcon, CloseSmallIcon, DeleteIcon, useMessages } from "@earendil-works/pi-roam/v1/web";
import { type PointerEvent, type ReactNode, useEffect, useRef, useState } from "react";
import styles from "./draw-layer.module.css";
import {
	areaBetween,
	areaOf,
	type Drawing,
	drawingMessage,
	drawnTo,
	isSlip,
	type Mark,
	MOST_MARKS,
	type Point,
	type StillPage,
	shortPlace,
	startedMark,
} from "./drawing.ts";
import { messages } from "./messages.ts";
import { drawnPicture, paint, paintCut } from "./paint.ts";
import { SendButton } from "./send-button.tsx";
import { SessionChoice } from "./session-choice.tsx";

const TOOLS = ["box", "arrow", "line", "words", "cut"] as const;
type Tool = (typeof TOOLS)[number];

/** What the pointer is drawing right now. */
type Stroke =
	| { readonly kind: "mark"; readonly mark: Mark }
	| { readonly kind: "cut"; readonly from: Point; readonly to: Point };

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
	const [sending, setSending] = useState(false);
	const { kept, sentence, session } = drawing;
	// Words left blank are there only while they are being written: a reload may have left some.
	const marks = drawing.marks.filter(
		(mark, index) => index === writing || mark.kind !== "words" || mark.text.trim() !== "",
	);

	useEffect(() => dialog.current?.showModal(), []);
	useEffect(() => {
		const pen = canvas.current?.getContext("2d");
		if (!pen || page === undefined) return;
		paint(pen, { page, width: still.width, marks: stroke?.kind === "mark" ? [...marks, stroke.mark] : marks });
		const cut = stroke?.kind === "cut" ? areaBetween(stroke.from, stroke.to) : kept;
		if (cut !== null) paintCut(pen, cut);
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
		const at = spotOf(event);
		setWriting(undefined);
		if (tool === "cut") setStroke({ kind: "cut", from: at, to: at });
		else if (marks.length < MOST_MARKS) setStroke({ kind: "mark", mark: startedMark(tool, at) });
	};
	const move = (event: PointerEvent<HTMLCanvasElement>): void => {
		if (stroke === undefined) return;
		const to = spotOf(event);
		setStroke(stroke.kind === "cut" ? { ...stroke, to } : { kind: "mark", mark: drawnTo(stroke.mark, to) });
	};
	const release = (): void => {
		setStroke(undefined);
		if (stroke === undefined) return;
		if (stroke.kind === "cut") {
			const area = areaBetween(stroke.from, stroke.to);
			if (isSlip(area)) return;
			onChange({ kept: area });
			setTool("box");
			return;
		}
		// Blank words from before went when this was pressed.
		const before = marks.filter((mark) => mark.kind !== "words" || mark.text.trim() !== "");
		if (stroke.mark.kind === "words") setWriting(before.length);
		else if (isSlip(areaOf(stroke.mark))) return;
		onChange({ marks: [...before, stroke.mark] });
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
				if (!sending) onClose();
			}}
			ref={dialog}
		>
			<div className={styles.stage}>
				<canvas
					aria-label={t("page")}
					className={styles.page}
					height={page?.naturalHeight ?? still.height}
					onPointerCancel={() => setStroke(undefined)}
					onPointerDown={press}
					onPointerMove={move}
					onPointerUp={release}
					ref={canvas}
					role="img"
					width={page?.naturalWidth ?? still.width}
				/>
			</div>
			<div className={styles.panel}>
				<div className={styles.row}>
					<SegmentedControl.Root
						aria-label={t("tools")}
						density="compact"
						disabled={sending}
						onValueChange={([next]) => setTool(TOOLS.find((known) => known === next) ?? tool)}
						value={[tool]}
					>
						{TOOLS.map((each) => (
							<SegmentedControl.Item key={each} value={each}>
								{t(each)}
							</SegmentedControl.Item>
						))}
					</SegmentedControl.Root>
					<span className={styles.gap} />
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
				{marks.length === 0 && kept === null ? null : (
					<ul aria-label={t("marks")} className={styles.marks}>
						{kept === null ? null : (
							<li>
								<Button
									density="compact"
									disabled={sending}
									hierarchy="secondary"
									onClick={() => onChange({ kept: null })}
								>
									{t("wholePage")}
								</Button>
							</li>
						)}
						{marks.map((mark, index) => (
							// A mark is told apart by its number alone: two may be alike.
							// biome-ignore lint/suspicious/noArrayIndexKey: the number is what the row shows and takes back.
							<li className={styles.mark} key={index}>
								<span>{t("mark", index + 1, t(mark.kind), shortPlace(mark, still.parts))}</span>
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
				{written?.kind === "words" && writing !== undefined ? (
					<div className={styles.row}>
						<TextArea
							aria-label={t("wordsLabel")}
							// Opened by a press on the picture, to write there.
							autoFocus
							className={styles.text}
							key={`words ${writing}`}
							maxLength={500}
							onValueChange={(text: string) => onChange({ marks: marks.with(writing, { ...written, text }) })}
							placeholder={t("wordsHint")}
							rows={1}
							value={written.text}
						/>
						<Button density="compact" hierarchy="secondary" onClick={() => setWriting(undefined)}>
							{t("keep")}
						</Button>
					</div>
				) : (
					<div className={styles.row}>
						<TextArea
							aria-label={t("sentence")}
							className={styles.text}
							key="sentence"
							maxLength={4000}
							onValueChange={(next: string) => onChange({ sentence: next })}
							placeholder={t("sentenceHint")}
							readOnly={sending}
							rows={2}
							value={sentence}
						/>
						<SessionChoice
							disabled={sending}
							onChoose={(next) => onChange({ session: next })}
							session={session}
						/>
						{session === null || page === undefined ? (
							<Button density="compact" disabled>
								{t("send")}
							</Button>
						) : (
							<SendButton
								key={session}
								message={() => drawingMessage({ marks, kept, sentence }, still)}
								onSending={setSending}
								onSent={onSent}
								picture={() => drawnPicture(page, { width: still.width, marks, kept })}
								requestId={drawing.requestId}
								session={session}
							/>
						)}
					</div>
				)}
			</div>
		</dialog>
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
