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
import type { ReactNode, Ref } from "react";
import { NotesMention, type SentNotes } from "./contract.ts";
import styles from "./draw-layer.module.css";
import { FileMention, type FileOnMachine } from "./file-mention.ts";
import { messages } from "./messages.ts";

const INFO = ["info"] as const;
const PICTURE = "drawing on the page.png";

/** The button for `session`, which `button` holds. The message is `sentence`, the list of `notes`, `details` and
 * `picture`, the last two made when it is pressed; `onSent` gets the session's name. */
export function SendButton({
	session,
	requestId,
	sentence,
	notes,
	details,
	picture,
	button,
	onSending,
	onSent,
}: {
	readonly session: SessionId;
	readonly requestId: string;
	readonly sentence: string;
	readonly notes: SentNotes["notes"];
	readonly details: () => string;
	readonly picture: () => Promise<Blob>;
	readonly button: Ref<HTMLButtonElement>;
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
	const ready = send !== undefined && plain !== undefined;
	const refusal = ((): string | undefined => {
		if (works.kind === "ready" && works.chosen === null) return t("noMachine");
		if (agent.kind === "unavailable" || (agent.kind === "ready" && send === undefined)) return t("mayNotSend");
		const failed = [works, agent, files].find(({ kind }) => kind === "unavailable" || kind === "failed");
		if (failed?.kind === "failed") return failed.error;
		return failed === undefined ? undefined : t("unreachable");
	})();

	const sendAll = async (): Promise<void> => {
		if (send === undefined || plain === undefined || machine === undefined) return;
		onSending(true);
		const result = await action.run(async (context) => {
			const attached = await attach(await picture(), { files: plain, machine, failed: t("notAttached") }, context);
			const listed =
				notes.length === 0
					? []
					: [mentionPart(NotesMention, { drawing: requestId, notes }, t("notesLabel", notes.length)), "\n\n"];
			const said = sentence.trim() === "" ? [] : [`${sentence.trim()}\n\n`];
			await send.submit(
				{ parts: [...said, ...listed, `${details()}\n\n`, attached], whenBusy: "followUp", requestId },
				context,
			);
		});
		onSending(false);
		if (result.kind === "done") onSent(name);
	};
	return (
		<>
			<Button
				data-page-drawing-send=""
				density="compact"
				disabled={!ready}
				onClick={sendAll}
				pending={action.pending}
				ref={button}
			>
				{t("send")}
			</Button>
			<ErrorLine text={action.error ?? refusal} />
			{ready || refusal !== undefined ? null : <span className={styles.quiet}>{t("connecting")}</span>}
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
