// In a message being written: each photo in it, small, with a pen on it. Pressed, it opens to be drawn on, and the marked
// photo goes back into the message in place of the plain one, whose file stays as it is.

import { Composer } from "@earendil-works/elanor-react";
import { checkValue, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import type { MentionPart } from "@earendil-works/pi-roam/v1/mentions";
import { createPortal, DrawIcon, useMessages, usePageSlot } from "@earendil-works/pi-roam/v1/web";
import type { MentionChip } from "@earendil-works/pi-roam/v1/web/mentions";
import type { ComposerButtonProps } from "@earendil-works/pi-roam/v1/web/transcript";
import { type ReactNode, useEffect, useRef, useState } from "react";
import styles from "./draw-layer.module.css";
import type { Mark } from "./drawing.ts";
import { FileMention, type FileOnMachine } from "./file-mention.ts";
import { messages } from "./messages.ts";
import { PhotoLayer } from "./photo-layer.tsx";
import { usePhoto } from "./use-photo.ts";
import { drawingWeb } from "./web-plugin.ts";

/**
 * What was drawn on a photo and not used yet, for as long as the page is open. Kept apart from its button: Roam builds the
 * message box anew when the window changes between wide and narrow.
 */
const DrawnSlot = drawingWeb.pageSlot<readonly Mark[]>("drawn-on-photo", { initial: [] });

/** What stands in a message besides words; of these only mentions have a type. */
type Chip = { readonly id: string; readonly label: string; readonly type?: string };

/** A photo in the message: the id of its chip there, its name, and the file. */
type Photo = { readonly chip: string; readonly name: string; readonly file: FileOnMachine };

export function PhotosInMessage({ where }: ComposerButtonProps): ReactNode {
	const actions = Composer.useActions();
	const photos = Composer.useValue<Chip, readonly Photo[]>(
		(message) => message.flatMap((piece) => (Composer.isChip(piece) ? photoOf(piece) : [])),
		(one, other) => one.length === other.length && one.every(({ chip }, index) => chip === other[index]?.chip),
	);
	/** Puts `marked` where `chip` stands in the message, if it still does. */
	const replace = (chip: string, marked: MentionPart): void => {
		let start = 0;
		for (const piece of actions.getValue()) {
			if (Composer.isChip(piece) && piece.id === chip) {
				actions.insert([{ ...marked, id: crypto.randomUUID() }], { at: { start, end: start + 1 } });
				return;
			}
			start += Composer.isChip(piece) ? 1 : piece.length;
		}
	};
	return photos.map((photo) => (
		<PhotoButton
			key={photo.chip}
			onUse={(marked) => replace(photo.chip, marked)}
			photo={photo}
			workspace={where.workspace}
		/>
	));
}

function PhotoButton({
	photo: { name, file },
	workspace,
	onUse,
}: {
	readonly photo: Photo;
	readonly workspace: WorkspaceId;
	readonly onUse: (marked: MentionPart) => void;
}): ReactNode {
	const { t } = useMessages(messages);
	const { photo, files } = usePhoto(workspace, file);
	const [open, setOpen] = useState(false);
	const [drawn, setDrawn] = usePageSlot(DrawnSlot, JSON.stringify([file.machine, file.path]));
	const small = useRef<HTMLCanvasElement>(null);
	useEffect(() => {
		const pen = small.current?.getContext("2d");
		if (!pen || photo === undefined) return;
		const { width, height } = pen.canvas;
		const scale = Math.max(width / photo.naturalWidth, height / photo.naturalHeight);
		const [wide, high] = [photo.naturalWidth * scale, photo.naturalHeight * scale];
		pen.drawImage(photo, (width - wide) / 2, (height - high) / 2, wide, high);
	}, [photo]);
	return (
		<>
			<button
				aria-label={t("drawOnOne", name)}
				className={styles.small}
				data-photo-drawing-button=""
				disabled={photo === undefined}
				onClick={() => setOpen(true)}
				title={t("drawOnOne", name)}
				type="button"
			>
				<canvas aria-hidden height={SMALL} ref={small} width={SMALL} />
				<DrawIcon />
				{t("drawShort")}
			</button>
			{!open || photo === undefined || files === undefined
				? null
				: createPortal(
						<PhotoLayer
							drawn={drawn}
							name={name}
							onClose={() => setOpen(false)}
							onDraw={setDrawn}
							onUse={(marked) => {
								setDrawn([]);
								onUse(marked);
							}}
							photo={photo}
							to={{ files, machine: file.machine }}
						/>,
						document.body,
					)}
		</>
	);
}

/** How many pixels a small photo has: twice what it shows, for a sharp screen. */
const SMALL = 64;

function photoOf(chip: Chip): Photo[] {
	const { id, label, type, subject } = chip as Chip & Partial<Pick<MentionChip, "subject">>;
	if (type !== FileMention.name || checkValue(FileMention.subject, subject) !== undefined) return [];
	// The check above says it is a file.
	const file = subject as FileOnMachine;
	return /\.(jpe?g|png|webp)$/i.test(file.path) ? [{ chip: id, name: label, file }] : [];
}
