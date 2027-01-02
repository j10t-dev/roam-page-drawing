// Which session a drawing goes to. Each coordinator has its workspace's droid, so that it is found by eye.

import { Dropdown } from "@earendil-works/elanor-react";
import { PI_WORKSPACE, type SessionId, sessionOf } from "@earendil-works/pi-roam/v1";
import { plugin, useMessages, useSelection, useTargetNames } from "@earendil-works/pi-roam/v1/web";
import type { ReactNode, RefObject } from "react";
import { Sessions } from "./contract.ts";
import styles from "./draw-layer.module.css";
import { messages } from "./messages.ts";
import { drawingPlugin } from "./plugin.ts";

const SCREEN = drawingPlugin.id("choice");

/** The droid of the workspace that `session` coordinates, as the sidebar has it. Your move draws it: none without it. */
export const CoordinatorDroid = plugin("j10t.your-move").component<{ readonly session: SessionId }>(
	"coordinator-droid",
);

/** The sessions the person can open, the one touched last first. The list opens inside `layer`. */
export function SessionChoice({
	session,
	disabled,
	layer,
	onChoose,
}: {
	readonly session: SessionId | null;
	readonly disabled: boolean;
	/** The open dialog this is in: what isn't inside it is behind it. */
	readonly layer: RefObject<HTMLElement | null>;
	readonly onChoose: (session: SessionId) => void;
}): ReactNode {
	const { t } = useMessages(messages);
	const listed = useSelection(Sessions, { workspace: PI_WORKSPACE, screen: SCREEN });
	const rows = listed.kind === "ready" ? listed.rows : [];
	// The chosen one may be too long ago for the list.
	const names = useTargetNames({
		workspaces: [...(session === null ? [] : [session]), ...rows.map(({ parent }) => parent)],
	});
	const recent = rows.map(({ row, name, parent }) => {
		const place = names.workspaces.get(parent)?.name;
		return { value: sessionOf(row), label: place === undefined ? name : t("inPlace", name, place) };
	});
	const older =
		session === null || recent.some(({ value }) => value === session) ? undefined : names.workspaces.get(session);
	const choices =
		session !== null && older !== undefined ? [{ value: session, label: older.name }, ...recent] : recent;
	// One that is gone, or not named yet, is no choice.
	const chosen = choices.find(({ value }) => value === session);
	return (
		<Dropdown.Root<SessionId>
			disabled={disabled}
			items={choices}
			onValueChange={(next) => next !== null && onChoose(next)}
			value={chosen?.value ?? null}
		>
			<Dropdown.Trigger aria-label={t("to")} className={styles.choice} density="compact">
				{chosen === undefined ? null : <CoordinatorDroid session={chosen.value} />}
				<Dropdown.Value className={styles.chosen} placeholder={t("chooseSession")} />
				<Dropdown.Icon />
			</Dropdown.Trigger>
			<Dropdown.Portal container={layer}>
				<Dropdown.Positioner>
					<Dropdown.Popup>
						<Dropdown.List>
							{choices.map(({ value, label }) => (
								<Dropdown.Item key={value} value={value}>
									<span className={styles.droid}>
										<CoordinatorDroid session={value} />
									</span>
									<Dropdown.ItemText>{label}</Dropdown.ItemText>
									<Dropdown.ItemIndicator />
								</Dropdown.Item>
							))}
						</Dropdown.List>
					</Dropdown.Popup>
				</Dropdown.Positioner>
			</Dropdown.Portal>
		</Dropdown.Root>
	);
}
