// A photo over the whole window, to circle something on it, point at it or write on it.

import { Button, IconButton, SegmentedControl } from "@earendil-works/elanor-react";
import type { Context, WorkspaceId } from "@earendil-works/pi-roam/v1";
import { Files } from "@earendil-works/pi-roam/v1/files";
import type { MentionPart } from "@earendil-works/pi-roam/v1/mentions";
import {
	CloseIcon,
	ErrorLine,
	type PlainAccess,
	useAction,
	useHeld,
	useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { attachPicture } from "./attach-picture.ts";
import styles from "./draw-layer.module.css";
import { isBlank, type Mark } from "./drawing.ts";
import type { FileOnMachine } from "./file-mention.ts";
import { messages } from "./messages.ts";
import { drawnPicture, fileOf } from "./paint.ts";
import { type Ground, MarkList, PictureStage } from "./picture-stage.tsx";

const TOOLS = ["line", "arrow", "words"] as const;
/** How long a photo's longer side counts as, so that a mark is as thick on a large photo as on a small one. */
const LONGER_SIDE = 1000;

/** The photo `file`, called `name`. `onUse` gets the marked one, attached in `workspace` as a file of its own. */
export function PhotoLayer({
	workspace,
	file,
	name,
	onUse,
	onClose,
}: {
	readonly workspace: WorkspaceId;
	readonly file: FileOnMachine;
	readonly name: string;
	readonly onUse: (marked: MentionPart) => void;
	readonly onClose: () => void;
}): ReactNode {
	const { t } = useMessages(messages);
	const dialog = useRef<HTMLDialogElement>(null);
	const hold = useHeld(Files, { workspace, machine: file.machine }, []);
	const files = hold.kind === "ready" ? hold.held.plain : undefined;
	const [photo, setPhoto] = useState<HTMLImageElement>();
	const [tool, setTool] = useState<(typeof TOOLS)[number]>("line");
	const [drawn, setDrawn] = useState<readonly Mark[]>([]);
	const [writing, setWriting] = useState<number>();
	const loading = useAction();
	const using = useAction();
	const marks = drawn.filter((mark, index) => index === writing || !isBlank(mark));
	const finished = drawn.filter((mark) => !isBlank(mark));
	const ground = groundOf(photo);

	useEffect(() => dialog.current?.showModal(), []);
	const { overlap } = loading;
	const gone = t("photoGone");
	useEffect(() => {
		if (files === undefined) return;
		void overlap((context) => photoAt(file.path, { files, gone }, context)).then(
			(loaded) => loaded.kind === "done" && setPhoto(loaded.value),
		);
	}, [files, file.path, gone, overlap]);

	const use = async (): Promise<void> => {
		if (files === undefined || photo === undefined) return;
		const sent = { left: 0, top: 0, width: ground.width, height: ground.height };
		const attached = await using.run(async (context) =>
			attachPicture(
				await fileOf(drawnPicture(photo, { width: ground.width, marks: finished, sent }), "image/jpeg"),
				{ files, machine: file.machine, name: markedName(name), failed: t("markedNotAttached") },
				context,
			),
		);
		if (attached.kind === "done") onUse(attached.value);
	};
	// A line by hand is what goes around something on a photo.
	const kindName = (kind: Mark["kind"]): string => t(kind === "line" ? "circle" : kind);
	const refused = hold.kind === "failed" ? hold.error : hold.kind === "unavailable" ? (hold.why ?? gone) : undefined;
	const error = refused ?? loading.error ?? using.error;
	return (
		<dialog
			aria-label={t("drawOnPhoto")}
			className={styles.layer}
			data-photo-drawing=""
			onCancel={(event) => {
				event.preventDefault();
				if (writing !== undefined) setWriting(undefined);
				else if (!using.pending) onClose();
			}}
			ref={dialog}
		>
			<PictureStage
				disabled={using.pending || photo === undefined}
				ground={ground}
				label={t("photo")}
				marks={marks}
				onMarks={setDrawn}
				onWriting={setWriting}
				picture={photo}
				tool={tool}
				writing={writing}
			/>
			<div className={styles.panel}>
				{marks.length === 0 ? (
					<span className={styles.marks}>
						{photo !== undefined ? t("photoHint") : error === undefined ? t("loadingPhoto") : null}
					</span>
				) : (
					<MarkList
						disabled={using.pending}
						ground={ground}
						marks={marks}
						nameOf={kindName}
						onMarks={setDrawn}
						onWriting={setWriting}
					/>
				)}
				<div className={styles.row}>
					<SegmentedControl.Root
						aria-label={t("tools")}
						density="compact"
						disabled={using.pending}
						onValueChange={([next]) => setTool(TOOLS.find((known) => known === next) ?? tool)}
						value={[tool]}
					>
						{TOOLS.map((each) => (
							<SegmentedControl.Item key={each} value={each}>
								{kindName(each)}
							</SegmentedControl.Item>
						))}
					</SegmentedControl.Root>
					<span className={styles.gap} />
					<ErrorLine text={error} />
					<Button
						data-photo-drawing-use=""
						density="compact"
						disabled={photo === undefined || finished.length === 0}
						onClick={use}
						pending={using.pending}
					>
						{t("useMarked")}
					</Button>
					<IconButton
						aria-label={t("closePhoto")}
						density="compact"
						disabled={using.pending}
						hierarchy="tertiary"
						onClick={onClose}
						title={t("closePhoto")}
					>
						<CloseIcon />
					</IconButton>
				</div>
			</div>
		</dialog>
	);
}

/** `photo` on a scale of its own; before it is there, room for one. */
function groundOf(photo: HTMLImageElement | undefined): Ground {
	const { naturalWidth, naturalHeight } = photo ?? { naturalWidth: 4, naturalHeight: 3 };
	const scale = LONGER_SIDE / Math.max(naturalWidth, naturalHeight);
	return { width: naturalWidth * scale, height: naturalHeight * scale, parts: [] };
}

/** The photo at `path`, ready to be drawn; else an error saying `gone`. */
async function photoAt(
	path: string,
	{ files, gone }: { readonly files: PlainAccess<typeof Files>; readonly gone: string },
	context: Context,
): Promise<HTMLImageElement> {
	const { url } = await files.download({ path }, context);
	const answer = await fetch(url, { signal: context.abortSignal ?? null });
	if (!answer.ok) throw new Error(gone);
	const address = URL.createObjectURL(await answer.blob());
	const photo = new Image();
	photo.src = address;
	try {
		await photo.decode();
	} catch {
		throw new Error(gone);
	} finally {
		URL.revokeObjectURL(address);
	}
	return photo;
}

/** `bed.png` as `bed (marked).jpg`, also when it was marked before. */
function markedName(name: string): string {
	return `${name.replace(/(?: \(marked\))?\.[^.]*$/, "")} (marked).jpg`;
}
