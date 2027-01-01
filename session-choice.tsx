// Which session a drawing goes to. The browser's own list: it finds by typing, and a phone shows it its own way.

import { PI_WORKSPACE, type SessionId, sessionOf } from "@earendil-works/pi-roam/v1";
import { useMessages, useSelection, useTargetNames } from "@earendil-works/pi-roam/v1/web";
import type { ReactNode } from "react";
import { Sessions } from "./contract.ts";
import styles from "./draw-layer.module.css";
import { messages } from "./messages.ts";
import { drawingPlugin } from "./plugin.ts";

const SCREEN = drawingPlugin.id("choice");

/** The sessions the person can open, the one touched last first. */
export function SessionChoice({
	session,
	disabled,
	onChoose,
}: {
	readonly session: SessionId | null;
	readonly disabled: boolean;
	readonly onChoose: (session: SessionId) => void;
}): ReactNode {
	const { t } = useMessages(messages);
	const listed = useSelection(Sessions, { workspace: PI_WORKSPACE, screen: SCREEN });
	const rows = listed.kind === "ready" ? listed.rows : [];
	// The chosen one may be too long ago for the list.
	const names = useTargetNames({
		workspaces: [...(session === null ? [] : [session]), ...rows.map(({ parent }) => parent)],
	});
	const choices = rows.map(({ row, name, parent }) => ({
		id: sessionOf(row),
		name,
		place: names.workspaces.get(parent)?.name,
	}));
	const chosen =
		session === null || choices.some(({ id }) => id === session) ? undefined : names.workspaces.get(session);
	return (
		<select
			aria-label={t("to")}
			className={styles.choice}
			disabled={disabled}
			onChange={({ target }) => {
				const picked = choices.find(({ id }) => id === target.value);
				if (picked !== undefined) onChoose(picked.id);
			}}
			// One that is gone, or not named yet, is no choice: else the list would show its first one.
			value={chosen !== undefined || choices.some(({ id }) => id === session) ? (session ?? "") : ""}
		>
			<option disabled value="">
				{t("chooseSession")}
			</option>
			{session !== null && chosen !== undefined ? <option value={session}>{chosen.name}</option> : null}
			{choices.map(({ id, name, place }) => (
				<option key={id} value={id}>
					{place === undefined ? name : t("inPlace", name, place)}
				</option>
			))}
		</select>
	);
}
