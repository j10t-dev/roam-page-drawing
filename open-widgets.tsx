// The widgets open on the page, and a look into each: a page may not look into one, so Roam is asked to run a little code
// in it, as its agents do. Roam lets those do so who may change the widget; for others it stays an empty box.

import {
	arr,
	checkValue,
	int,
	nullable,
	obj,
	type PersonId,
	type Schema,
	type Static,
	str,
	WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { type FrameRow, WidgetId, WidgetKind } from "@earendil-works/pi-roam/v1/html-widgets";
import { useAction, useMe, useTargetNames, useThing } from "@earendil-works/pi-roam/v1/web";
import { type ReactNode, useEffect, useRef } from "react";
import { LOOK_INSIDE } from "./look-inside.generated.ts";
import { Area } from "./part.ts";

/** A widget open on the page, in the frame that shows it. */
export type OpenWidget = {
	readonly workspace: WorkspaceId;
	readonly widget: WidgetId;
	readonly frame: HTMLIFrameElement;
};

/** What a look into a widget gives: its name, its picture as a data address, and its named parts. */
export type Look = Static<typeof Answer> & { readonly name: string };

/**
 * What a widget may answer. Its own code runs beside ours and could answer anything, and names end up in the person's
 * message: so each name is a kind of thing and a label in quotes, each attribute is one, and the picture is one.
 */
const Answer = obj({
	picture: str({ pattern: "^data:image/(webp|png);base64,[A-Za-z0-9+/=]+$" }),
	parts: arr(
		obj({
			name: str({ max: 160, pattern: '^([a-z ]+ "[^"\\r\\n]*")?$' }),
			mark: str({ max: 120, pattern: '^(data-[a-z-]+(="[A-Za-z0-9.-]*")?)?$' }),
			area: Area,
			within: nullable(int({ min: 0 })),
		}),
		{ max: 5000 },
	),
});

/** The widget `frame` shows, by the address Roam gives its frames; nothing for a frame of something else. */
export function widgetIn(frame: HTMLIFrameElement): OpenWidget | undefined {
	const [, , plugin, route, workspace, widget] = new URL(frame.src, document.baseURI).pathname.split("/");
	if (plugin !== "pi.html-widgets" || route !== "frame") return undefined;
	const place = shaped(WorkspaceId, workspace);
	const thing = shaped(WidgetId, widget);
	return place === undefined || thing === undefined ? undefined : { workspace: place, widget: thing, frame };
}

/** `value` if it has the shape `schema` says. */
function shaped<T>(schema: Schema<T>, value: unknown): T | undefined {
	// SAFETY: `checkValue` found no fault with the value against the schema of `T`; it answers the fault, not the type.
	// Verified by: "its name, its parts and its picture are on the page" in test/whole-page.test.ts.
	return checkValue(schema, value) === undefined ? (value as T) : undefined;
}

/** How long a widget has to answer, and how long Roam has to bring that. One asleep would keep the page waiting. */
const WAIT_MS = 2000;
export const LONGEST_LOOK_MS = 3000;

/** Looks into `open` once and tells `onLooked`, with nothing if it couldn't. */
export function LookInside({
	open: { workspace, widget, frame },
	notShown,
	onLooked,
}: {
	readonly open: OpenWidget;
	readonly notShown: string;
	readonly onLooked: (look: Look | undefined) => void;
}): ReactNode {
	const hold = useThing(WidgetKind, workspace, widget, ["frames"]);
	const names = useTargetNames({ things: [widget] });
	const caller = useMe();
	const action = useAction();
	const asked = useRef(false);
	useEffect(() => {
		if (asked.current || hold.kind === "loading" || names.loading || caller === undefined) return;
		asked.current = true;
		const name = names.things.get(widget)?.name ?? "";
		const write = hold.kind === "ready" ? hold.held.can.write : undefined;
		const shown =
			hold.kind === "ready" && caller.kind === "person"
				? shownIn(frame, hold.held.data.frames, caller.person)
				: undefined;
		if (write === undefined || shown === undefined) {
			onLooked(undefined);
			return;
		}
		const code = `${LOOK_INSIDE}\nreturn drawing.lookInside(${JSON.stringify(notShown)});`;
		void action
			.run((context) => write.run({ frame: shown.frame, code, waitMs: WAIT_MS }, context))
			.then((answer) => {
				const look = answer.kind === "done" && answer.value.ok ? shaped(Answer, answer.value.value) : undefined;
				onLooked(look === undefined ? undefined : { ...look, name });
			});
	});
	return null;
}

/**
 * The row of `frame` among the frames Roam knows the widget to be open in: this person's, in front, of the same version
 * and as large. None if two are alike: the other one may be scrolled elsewhere.
 */
function shownIn(frame: HTMLIFrameElement, rows: readonly FrameRow[], me: PersonId): FrameRow | undefined {
	const alike = rows.filter(
		({ by, visible, version, width, height }) =>
			by.kind === "person" &&
			by.person === me &&
			visible &&
			String(version) === frame.dataset.htmlWidgetsFrame &&
			Math.abs(width - frame.clientWidth) <= 1 &&
			Math.abs(height - frame.clientHeight) <= 1,
	);
	return alike.length === 1 ? alike[0] : undefined;
}
