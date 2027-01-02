// Sends a drawing to the agent of one session, as the person's own message with the picture attached.

import { Button } from "@earendil-works/elanor-react";
import type { SessionId } from "@earendil-works/pi-roam/v1";
import { Files } from "@earendil-works/pi-roam/v1/files";
import { mentionPart } from "@earendil-works/pi-roam/v1/mentions";
import { AgentConversation } from "@earendil-works/pi-roam/v1/sessions";
import { ErrorLine, useAction, useHeld, useMessages, useWorkspace } from "@earendil-works/pi-roam/v1/web";
import { useConversationLocation } from "@earendil-works/pi-roam/v1/web/sessions";
import { type ReactNode, type Ref, useEffect, useRef } from "react";
import { attachPicture } from "./attach-picture.ts";
import { NotesMention, type SentNotes } from "./contract.ts";
import styles from "./draw-layer.module.css";
import { messages } from "./messages.ts";
import { painted } from "./painted.ts";

const INFO = ["info"] as const;
const PICTURE = "drawing on the page.png";

/**
 * The button for `session`, which `button` holds. The message is `sentence`, the list of `notes`, `details` and
 * `picture`, the last two made when it is sent: once it `isSending` and there is a `picture`. `noPicture` says why there
 * won't be one. `onSending` gets the session's name at the press, and nothing once it failed; `onSent` gets it when it is
 * sent.
 */
export function SendButton({
	session,
	requestId,
	sentence,
	notes,
	details,
	picture,
	noPicture,
	isSending,
	button,
	onSending,
	onSent,
}: {
	readonly session: SessionId;
	readonly requestId: string;
	readonly sentence: string;
	readonly notes: SentNotes["notes"];
	readonly details: () => string;
	readonly picture: (() => Promise<Blob>) | undefined;
	readonly noPicture: string | undefined;
	readonly isSending: boolean;
	readonly button: Ref<HTMLButtonElement>;
	readonly onSending: (session: string | undefined) => void;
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
		if (send === undefined || plain === undefined || machine === undefined || picture === undefined) return;
		const result = await action.run(async (context) => {
			// The page is free first.
			await painted();
			const attached = await attachPicture(
				await picture(),
				{ files: plain, machine, name: PICTURE, failed: t("notAttached") },
				context,
			);
			const listed =
				notes.length === 0
					? []
					: [
							mentionPart(
								NotesMention,
								{ drawing: requestId, notes, picture: attached.subject },
								t("notesLabel", notes.length),
							),
							"\n\n",
						];
			const said = sentence.trim() === "" ? [] : [`${sentence.trim()}\n\n`];
			await send.submit(
				{ parts: [...said, ...listed, `${details()}\n\n`, attached], whenBusy: "followUp", requestId },
				context,
			);
		});
		if (result.kind === "done") onSent(name);
		else onSending(undefined);
	};
	const isOut = useRef(false);
	// After each render, as the picture or the session may only be there by then.
	useEffect(() => {
		if (!isSending || isOut.current) return;
		if (refusal !== undefined || noPicture !== undefined) return onSending(undefined);
		if (!ready || picture === undefined) return;
		isOut.current = true;
		void sendAll().finally(() => {
			isOut.current = false;
		});
	});
	return (
		<>
			<Button
				data-page-drawing-send=""
				density="compact"
				disabled={!ready}
				onClick={() => onSending(name)}
				pending={isSending}
				ref={button}
			>
				{t("send")}
			</Button>
			<ErrorLine text={action.error ?? noPicture ?? refusal} />
			{ready || refusal !== undefined ? null : <span className={styles.quiet}>{t("connecting")}</span>}
		</>
	);
}
