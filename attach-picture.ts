// A picture as an attachment of a session, like any other file a person attaches.

import type { Context } from "@earendil-works/pi-roam/v1";
import type { Files } from "@earendil-works/pi-roam/v1/files";
import { type MentionPart, mentionPart } from "@earendil-works/pi-roam/v1/mentions";
import type { PlainAccess } from "@earendil-works/pi-roam/v1/web";
import { FileMention, type FileOnMachine } from "./file-mention.ts";

/** The machine a session's attachments go to, and its files as the person reaches them there. */
export type AttachTo = { readonly files: PlainAccess<typeof Files>; readonly machine: FileOnMachine["machine"] };

/** Puts `picture`, as `name`, where Pi Roam keeps what people attach, on `machine`. */
export async function attachPicture(
	picture: Blob,
	{ files, machine, name, failed }: AttachTo & { readonly name: string; readonly failed: string },
	context: Context,
): Promise<MentionPart & { readonly subject: FileOnMachine }> {
	const { url, path } = await files.attach({ name }, context);
	const answer = await fetch(url, { method: "PUT", body: picture, signal: context.abortSignal ?? null }).catch(
		() => undefined,
	);
	if (answer?.ok !== true) throw new Error(failed);
	return mentionPart(FileMention, { machine, path }, name);
}
