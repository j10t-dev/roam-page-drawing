// The picture of a drawing, read for the agent beside its notes: Roam 1.12 reads no file a message names when it lies on
// another machine than Roam's own. Its makers have mended that for the version after it, which is when this file can go.

import { type Context, parentPath } from "@earendil-works/pi-roam/v1";
import { type WorkerRuntime, withChordHost } from "@earendil-works/pi-roam/v1/worker";
import type { ExpandAt, Expanded } from "@earendil-works/pi-roam/v1/worker/mentions";
import type { FileOnMachine } from "./file-mention.ts";

type Content = Extract<Expanded, { kind: "expanded" }>["content"][number];

/** As much of a picture as Roam gives a model itself. */
const MAX_BYTES = 20 * 1024 * 1024;

/** The PNG at `picture`; none where Roam reads it itself, or where it can't be read. */
export async function pictureForAgent(
	{ machine, path }: FileOnMachine,
	at: Pick<ExpandAt, "envAt">,
	host: WorkerRuntime["host"],
	context: Context,
): Promise<Content | undefined> {
	const place = { machine, folder: parentPath(path) ?? "/" };
	if ((await at.envAt(place, context)) !== undefined) return undefined;
	// What Roam leaves out: that the call is from this session's process.
	const env = await at.envAt(place, withChordHost(host, context));
	const opened = await env?.openBinaryReader(path, undefined, context);
	if (!opened?.ok) return undefined;
	try {
		const info = await opened.value.info(context);
		if (!info.ok || info.value.size > MAX_BYTES) return undefined;
		const bytes = await opened.value.read(0, info.value.size, context);
		if (!bytes.ok) return undefined;
		return { type: "image", data: Buffer.from(bytes.value).toString("base64"), mimeType: "image/png" };
	} finally {
		await opened.value.close(context);
	}
}
