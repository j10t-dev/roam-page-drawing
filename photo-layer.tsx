// A photo over the whole window, to circle something on it, point at it or write on it.

import { Button, IconButton, Input, SegmentedControl } from "@earendil-works/elanor-react";
import type { MentionPart } from "@earendil-works/pi-roam/v1/mentions";
import { CloseIcon, ErrorLine, useAction, useMessages } from "@earendil-works/pi-roam/v1/web";
import { type ReactNode, type SyntheticEvent, useEffect, useEffectEvent, useRef, useState } from "react";
import { type AttachTo, attachPicture } from "./attach-picture.ts";
import styles from "./draw-layer.module.css";
import type { Mark } from "./drawing.ts";
import { messages } from "./messages.ts";
import { markedName, PAD_TOOLS, type PadTool, type PhotoPad, photoPad } from "./photo-pad.ts";

/** What a tool is called on a photo: a line by hand is what goes around something. */
const TOOL_NAMES = { line: "circle", arrow: "arrow", words: "words" } as const;

/**
 * `photo`, called `name`, with the marks `drawn` on it. `onDraw` gets them each time one was made or taken back. `onUse`
 * gets the marked photo, attached by `to` as a file of its own.
 */
export function PhotoLayer({
	photo,
	name,
	drawn,
	onDraw,
	to,
	onUse,
	onClose,
}: {
	readonly photo: HTMLImageElement;
	readonly name: string;
	readonly drawn: readonly Mark[];
	readonly onDraw: (marks: readonly Mark[]) => void;
	readonly to: AttachTo;
	readonly onUse: (marked: MentionPart) => void;
	readonly onClose: () => void;
}): ReactNode {
	const { t } = useMessages(messages);
	const dialog = useRef<HTMLDialogElement>(null);
	const canvas = useRef<HTMLCanvasElement>(null);
	const [pad, setPad] = useState<PhotoPad>();
	const [tool, setTool] = useState<PadTool>("line");
	const [count, setCount] = useState(drawn.length);
	const drawnBefore = useEffectEvent(() => drawn);
	const keep = useEffectEvent(onDraw);
	const [words, setWords] = useState<string>();
	const using = useAction();

	useEffect(() => {
		dialog.current?.showModal();
		if (canvas.current === null) return;
		const made = photoPad(canvas.current, photo, {
			marks: drawnBefore(),
			onChange: (marks) => {
				keep(marks);
				setCount(marks.length);
			},
			onWords: () => setWords((written) => written ?? ""),
		});
		setPad(made);
		return made.close;
	}, [photo]);

	const choose = (next: PadTool): void => {
		setTool(next);
		setWords(undefined);
		pad?.use(next);
	};
	const write = (text: string): void => {
		pad?.write(text);
		setWords(undefined);
	};
	/** What was drawn stays, and what stands in the field is part of it. */
	const close = (): void => {
		if (words !== undefined) write(words);
		onClose();
	};
	const use = async (): Promise<void> => {
		if (pad === undefined) return;
		// What stands in the field counts, also without a press on its button.
		if (words !== undefined) write(words);
		const attached = await using.run(async (context) =>
			attachPicture(await pad.marked(), { ...to, name: markedName(name), failed: t("markedNotAttached") }, context),
		);
		if (attached.kind === "done") onUse(attached.value);
	};
	return (
		<dialog
			aria-label={t("drawOnPhoto")}
			className={styles.layer}
			data-photo-drawing=""
			onCancel={(event) => {
				event.preventDefault();
				if (words !== undefined) write("");
				else if (!using.pending) close();
			}}
			// It stands in the message box as React sees it, which would take a press or a key here for one of its own.
			onKeyDown={stop}
			onMouseDown={stop}
			onPointerDown={stop}
			ref={dialog}
		>
			<canvas aria-label={t("photo")} className={styles.photo} inert={using.pending} ref={canvas} role="img" />
			<div className={styles.panel}>
				<ErrorLine text={using.error} />
				{words === undefined ? (
					<div className={`${styles.row} ${styles.tools}`}>
						<SegmentedControl.Root
							aria-label={t("tools")}
							disabled={using.pending}
							onValueChange={([next]) => choose(PAD_TOOLS.find((known) => known === next) ?? tool)}
							value={[tool]}
						>
							{PAD_TOOLS.map((each) => (
								<SegmentedControl.Item key={each} value={each}>
									{t(TOOL_NAMES[each])}
								</SegmentedControl.Item>
							))}
						</SegmentedControl.Root>
						<Button
							data-photo-drawing-back=""
							disabled={count === 0 || using.pending}
							hierarchy="secondary"
							onClick={() => pad?.stepBack()}
						>
							{t("stepBack")}
						</Button>
					</div>
				) : (
					<div className={styles.row}>
						<Input
							aria-label={t("photoWords")}
							// Opened by a tap on the photo, to write there.
							autoFocus
							className={styles.text}
							maxLength={200}
							onKeyDown={(event) => {
								if (event.key === "Enter" && !event.nativeEvent.isComposing) write(words);
							}}
							onValueChange={setWords}
							placeholder={t("photoWords")}
							value={words}
						/>
						<Button hierarchy="secondary" onClick={() => write(words)}>
							{t("putThere")}
						</Button>
					</div>
				)}
				<div className={styles.row}>
					<IconButton
						aria-label={t("closePhoto")}
						disabled={using.pending}
						hierarchy="tertiary"
						onClick={close}
						title={t("closePhoto")}
					>
						<CloseIcon />
					</IconButton>
					<span className={styles.hint}>{count === 0 ? t("photoHint") : null}</span>
					<Button
						data-photo-drawing-use=""
						disabled={count === 0 && !words?.trim()}
						onClick={use}
						pending={using.pending}
					>
						{t("useMarked")}
					</Button>
				</div>
			</div>
		</dialog>
	);
}

function stop(event: SyntheticEvent): void {
	event.stopPropagation();
}
