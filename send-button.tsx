// Sends a drawing to the agent of one session, as the person's own message with the picture attached.

import { Button } from "@earendil-works/elanor-react";
import type { Context, SessionId } from "@earendil-works/pi-roam/v1";
import { Files } from "@earendil-works/pi-roam/v1/files";
import { type MentionPart, mentionPart } from "@earendil-works/pi-roam/v1/mentions";
import { AgentConversation } from "@earendil-works/pi-roam/v1/sessions";
import {
	ErrorLine,
	type PlainAccess,
	useAction,
	useHeld,
	useMessages,
	useWorkspace,
} from "@earendil-works/pi-roam/v1/web";
import { useConversationLocation } from "@earendil-works/pi-roam/v1/web/sessions";
import type { ReactNode } from "react";
import { FileMention, type FileOnMachine } from "./file-mention.ts";
import { messages } from "./messages.ts";

const INFO = ["info"] as const;
const PICTURE = "drawing on the page.png";

/** The button for `session`. `message` and `picture` are made when it is pressed; `onSent` gets the session's name. */
export function SendButton({
	session,
	requestId,
	message,
	picture,
	onSending,
	onSent,
}: {
	readonly session: SessionId;
	readonly requestId: string;
	readonly message: () => string;
	readonly picture: () => Promise<Blob>;
	readonly onSending: (sending: boolean) => void;
	readonly onSent: (session: string) => void;
}): ReactNode {
	const { t } = useMessages(messages);
	const workspace = useWorkspace(session, INFO);
	const name = workspace.kind === "ready" ? workspace.held.data.info.name : "";
	const works = useConversationLocation(session, undefined);
	const machine = works.kind === "ready" ? works.chosen?.machine : undefined;
	const agent = useHeld(
		AgentConversation,
		works.kind === "ready" ? { session, conversation: works.key } : undefined,
		[],
	);
	const files = useHeld(Files, machine === undefined ? undefined : { workspace: session, machine }, []);
	const action = useAction();
	const send = agent.kind === "ready" ? agent.held.can.send : undefined;
	const plain = files.kind === "ready" ? files.held.plain : undefined;
	const refusal =
		works.kind === "ready" && works.chosen === null
			? t("noMachine")
			: agent.kind === "unavailable" || (agent.kind === "ready" && send === undefined)
				? t("mayNotSend")
				: agent.kind === "failed"
					? agent.error
					: files.kind === "failed"
						? files.error
						: undefined;

	const sendAll = async (): Promise<void> => {
		if (send === undefined || plain === undefined || machine === undefined) return;
		onSending(true);
		const result = await action.run(async (context) => {
			const attached = await attach(await picture(), { files: plain, machine, failed: t("notAttached") }, context);
			await send.submit({ parts: [`${message()}\n\n`, attached], whenBusy: "followUp", requestId }, context);
		});
		onSending(false);
		if (result.kind === "done") onSent(name);
	};
	return (
		<>
			<Button
				density="compact"
				disabled={send === undefined || plain === undefined}
				onClick={sendAll}
				pending={action.pending}
			>
				{t("send")}
			</Button>
			<ErrorLine text={action.error ?? refusal} />
		</>
	);
}

/** Puts `picture` where Pi Roam keeps what people attach, on `machine`. */
async function attach(
	picture: Blob,
	{
		files,
		machine,
		failed,
	}: {
		readonly files: PlainAccess<typeof Files>;
		readonly machine: FileOnMachine["machine"];
		readonly failed: string;
	},
	context: Context,
): Promise<MentionPart> {
	const { url, path } = await files.attach({ name: PICTURE }, context);
	const answer = await fetch(url, { method: "PUT", body: picture, signal: context.abortSignal ?? null }).catch(
		() => undefined,
	);
	if (answer?.ok !== true) throw new Error(failed);
	return mentionPart(FileMention, { machine, path }, PICTURE);
}
