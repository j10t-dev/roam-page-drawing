// The notes in the message a person sent, where its mention of them stands: each with its number, ticked once an agent
// has done it, with the agent's line.

import { CheckIcon, useHeld, useMessages } from "@earendil-works/pi-roam/v1/web";
import type { ChipProps } from "@earendil-works/pi-roam/v1/web/mentions";
import type { ReactNode } from "react";
import { type SentNotes, Ticks } from "./contract.ts";
import { messages } from "./messages.ts";
import styles from "./notes-chip.module.css";

const NOTES = ["notes"] as const;

/** The notes' list in a sent message; only their label in a composer. */
export function NotesChip({ subject, label, where, place }: ChipProps<SentNotes>): ReactNode {
	const { t } = useMessages(messages);
	const inChat = place === "transcript" ? where.session : undefined;
	const hold = useHeld(Ticks, inChat === undefined ? undefined : { session: inChat, drawing: subject.drawing }, NOTES);
	if (inChat === undefined) return <span>{`@${label}`}</span>;
	const isKnown = hold.kind === "ready";
	const rows = isKnown ? hold.held.data.notes.rows : [];
	const did = new Map(rows.map((row) => [row.number, row.did]));
	const done = subject.notes.filter(({ number }) => did.get(number)).length;
	return (
		<span className={styles.notes} data-page-drawing-notes={subject.drawing}>
			<b>{isKnown ? t("doneOf", done, subject.notes.length) : label}</b>
			{subject.notes.map(({ number, words }) => {
				const line = did.get(number) ?? "";
				const isDone = line !== "";
				return (
					<span className={styles.note} data-done={isDone ? "" : undefined} key={number}>
						<span aria-hidden={!isKnown} aria-label={t(isDone ? "noteDone" : "noteOpen", number)} role="img">
							{isDone ? <CheckIcon /> : null}
						</span>
						<span>
							{`${number}. ${words}`}
							{isDone ? <small>{line}</small> : null}
						</span>
					</span>
				);
			})}
		</span>
	);
}
