// A photo of a message, ready to be shown and drawn on.

import type { Context, WorkspaceId } from "@earendil-works/pi-roam/v1";
import { Files } from "@earendil-works/pi-roam/v1/files";
import { type PlainAccess, useAction, useHeld } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useState } from "react";
import type { FileOnMachine } from "./file-mention.ts";

type FilesAccess = PlainAccess<typeof Files>;

/** The photo `file`, and the files of its machine as the person reaches them from `workspace`; each once it is there. */
export function usePhoto(
	workspace: WorkspaceId,
	{ machine, path }: FileOnMachine,
): { readonly photo: HTMLImageElement | undefined; readonly files: FilesAccess | undefined } {
	const hold = useHeld(Files, { workspace, machine }, []);
	const files = hold.kind === "ready" ? hold.held.plain : undefined;
	const [photo, setPhoto] = useState<HTMLImageElement>();
	const { overlap } = useAction();
	useEffect(() => {
		if (files === undefined) return;
		void overlap((context) => photoAt(path, files, context)).then(
			(loaded) => loaded.kind === "done" && setPhoto(loaded.value),
		);
	}, [files, path, overlap]);
	return { photo, files };
}

async function photoAt(path: string, files: FilesAccess, context: Context): Promise<HTMLImageElement> {
	const { url } = await files.download({ path }, context);
	const answer = await fetch(url, { signal: context.abortSignal ?? null });
	if (!answer.ok) throw new Error(`The photo's address answered ${answer.status}.`);
	const address = URL.createObjectURL(await answer.blob());
	const photo = new Image();
	photo.src = address;
	try {
		await photo.decode();
	} finally {
		URL.revokeObjectURL(address);
	}
	return photo;
}
