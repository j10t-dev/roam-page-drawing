// Below a message being written: a button for each photo in it, to draw on it. The marked photo goes back into the
// message in place of the plain one, whose file stays as it is.

import { Button, Composer } from "@earendil-works/elanor-react";
import { checkValue } from "@earendil-works/pi-roam/v1";
import type { MentionPart } from "@earendil-works/pi-roam/v1/mentions";
import { createPortal, DrawIcon, useMessages } from "@earendil-works/pi-roam/v1/web";
import type { MentionChip } from "@earendil-works/pi-roam/v1/web/mentions";
import type { ComposerButtonProps } from "@earendil-works/pi-roam/v1/web/transcript";
import { type ReactNode, useState } from "react";
import { FileMention, type FileOnMachine } from "./file-mention.ts";
import { messages } from "./messages.ts";
import { PhotoLayer } from "./photo-layer.tsx";

/** What stands in a message besides words; of these only mentions have a type. */
type Chip = { readonly id: string; readonly label: string; readonly type?: string };

/** A photo in the message: the id of its chip there, its name, and the file. */
type Photo = { readonly chip: string; readonly name: string; readonly file: FileOnMachine };

export function PhotosInMessage({ where }: ComposerButtonProps): ReactNode {
	const { t } = useMessages(messages);
	const actions = Composer.useActions();
	const photos = Composer.useValue<Chip, readonly Photo[]>(
		(message) => message.flatMap((piece) => (Composer.isChip(piece) ? photoOf(piece) : [])),
		(one, other) => one.length === other.length && one.every(({ chip }, index) => chip === other[index]?.chip),
	);
	const [opened, setOpened] = useState<Photo>();

	const replace = (marked: MentionPart): void => {
		let start = 0;
		for (const piece of actions.getValue()) {
			if (Composer.isChip(piece) && piece.id === opened?.chip) {
				actions.insert([{ ...marked, id: crypto.randomUUID() }], { at: { start, end: start + 1 } });
				break;
			}
			start += Composer.isChip(piece) ? 1 : piece.length;
		}
		setOpened(undefined);
	};
	return (
		<>
			{photos.map((photo) => (
				<Button
					data-photo-drawing-button=""
					density="compact"
					hierarchy="tertiary"
					key={photo.chip}
					onClick={() => setOpened(photo)}
				>
					<DrawIcon />
					{photos.length === 1 ? t("drawOnPhoto") : t("drawOnOne", photo.name)}
				</Button>
			))}
			{opened === undefined
				? null
				: createPortal(
						<PhotoLayer
							file={opened.file}
							name={opened.name}
							onClose={() => setOpened(undefined)}
							onUse={replace}
							workspace={where.workspace}
						/>,
						document.body,
					)}
		</>
	);
}

function photoOf(chip: Chip): Photo[] {
	const { id, label, type, subject } = chip as Chip & Partial<Pick<MentionChip, "subject">>;
	if (type !== FileMention.name || checkValue(FileMention.subject, subject) !== undefined) return [];
	// The check above says it is a file.
	const file = subject as FileOnMachine;
	return /\.(jpe?g|png|webp)$/i.test(file.path) ? [{ chip: id, name: label, file }] : [];
}
