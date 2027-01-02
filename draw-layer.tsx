// The drawing over the whole window: the page held still, a little smaller so that nothing covers it, and below it what
// to draw with, the marks so far, the message and where it goes.

import { Button, IconButton, SegmentedControl, TextArea } from "@earendil-works/elanor-react";
import { CloseIcon, DeleteIcon, useMessages } from "@earendil-works/pi-roam/v1/web";
import { type ReactNode, useEffect, useRef, useState } from "react";
import styles from "./draw-layer.module.css";
import { type Drawing, drawingMessage, listedNotes, type Mark, type StillPage, sentArea } from "./drawing.ts";
import { isBlank } from "./marks.ts";
import { messages } from "./messages.ts";
import { drawnPicture, fileOf, widthOfWords } from "./paint.ts";
import type { Area } from "./part.ts";
import { isEnter, MarkList, PictureStage, type Tool } from "./picture-stage.tsx";
import { SendButton } from "./send-button.tsx";
import { SessionChoice } from "./session-choice.tsx";

const TOOLS = ["box", "arrow", "line", "words"] as const;
const SHOWS = ["aroundMarks", "page", "chosen"] as const;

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
	const page = usePicture(still.picture);
	const [tool, setTool] = useState<Tool>("box");
	const [writing, setWriting] = useState<number>();
	const [sending, setSending] = useState(false);
	const sendButton = useRef<HTMLButtonElement>(null);
	const { shows, sentence, session } = drawing;
	// Words left blank are there only while they are being written: a reload may have left some.
	const marks = drawing.marks.filter((mark, index) => index === writing || !isBlank(mark));

	const sent = sentArea({ marks, shows }, still, widthOfWords);

	useEffect(() => dialog.current?.showModal(), []);
	const onMarks = (next: Mark[]): void => onChange({ marks: next });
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
			<PictureStage
				disabled={sending}
				ground={still}
				label={t("heldPage")}
				marks={marks}
				onMarks={onMarks}
				onPart={(area) => {
					onChange({ shows: area });
					setTool("box");
				}}
				onWriting={setWriting}
				picture={page}
				sent={sent}
				tool={tool}
				writing={writing}
			/>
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
					<MarkList disabled={sending} ground={still} marks={marks} onMarks={onMarks} onWriting={setWriting} />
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
					<SessionChoice
						disabled={sending}
						layer={dialog}
						onChoose={(next) => onChange({ session: next })}
						session={session}
					/>
					{session === null || page === undefined ? (
						<Button density="compact" disabled>
							{t("send")}
						</Button>
					) : (
						<SendButton
							button={sendButton}
							key={session}
							details={() => drawingMessage({ marks, shows }, still, widthOfWords)}
							notes={listedNotes(marks, still.parts)}
							sentence={sentence}
							onSending={setSending}
							onSent={onSent}
							picture={() => fileOf(drawnPicture(page, { width: still.width, marks, sent }), "image/png")}
							requestId={drawing.requestId}
							session={session}
						/>
					)}
				</div>
			</div>
		</dialog>
	);
}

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
