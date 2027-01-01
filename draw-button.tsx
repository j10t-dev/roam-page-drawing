// The button every page has in its title bar: it holds the page still and opens the drawing on it, or opens the drawing
// that waits to be sent.

import { IconButton } from "@earendil-works/elanor-react";
import { nullable, type SessionId, sessionOf, uuidv7 } from "@earendil-works/pi-roam/v1";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	type Command,
	createPortal,
	DrawIcon,
	useAction,
	useCommand,
	useMessages,
	usePageSlot,
	useWorkspace,
} from "@earendil-works/pi-roam/v1/web";
import { TitleBarItem } from "@earendil-works/pi-roam/v1/web/chrome";
import { useRoute } from "@earendil-works/pi-roam/v1/web/kit";
import { type ReactNode, useEffect, useState } from "react";
import styles from "./draw-layer.module.css";
import { DrawLayer } from "./draw-layer.tsx";
import { Drawing, StillPage } from "./drawing.ts";
import { messages } from "./messages.ts";
import { LONGEST_LOOK_MS, type Look, LookInside, type OpenWidget, widgetIn } from "./open-widgets.tsx";
import { namedParts, withInside } from "./page-parts.ts";
import { pagePicture } from "./page-picture.ts";
import { drawingPlugin } from "./plugin.ts";
import { drawingWeb } from "./web-plugin.ts";

/** The same as the button, in ⌘K, and with a key if a person gives it one. */
export const DrawCommand: Command = {
	id: drawingPlugin.id("draw"),
	title: messages.message("draw"),
	icon: DrawIcon,
};

/** The page held still, kept in the browser until the drawing on it is sent, so that a reload doesn't lose it. */
const StillSlot = drawingWeb.pageSlot<StillPage | null>("still-page", {
	initial: null,
	stored: { version: 2, schema: nullable(StillPage), evict: "last" },
});

/** What was drawn on it. Apart from the page's picture, which is large and doesn't change. */
const DrawingSlot = drawingWeb.pageSlot<Drawing | null>("drawing", {
	initial: null,
	stored: { version: 3, schema: nullable(Drawing), evict: "last" },
});

const INFO = ["info"] as const;
/** How long the button says where a drawing went. */
const SAID_FOR = 6000;

/** The button, and the drawing while it is open. */
export function DrawButton(): ReactNode {
	const { t } = useMessages(messages);
	const open = useOpenSession();
	const [still, setStill] = usePageSlot(StillSlot);
	const [drawing, setDrawing] = usePageSlot(DrawingSlot);
	const [shown, setShown] = useState(false);
	const [sentTo, setSentTo] = useState<string>();
	const holding = useAction();
	const [asked, setAsked] = useState<readonly AskedWidget[]>([]);
	// Another tab may have held another page still since. And one with nothing on it is not worth an old page.
	const waits = still !== null && drawing?.still === still.id && isBegun(drawing);

	useEffect(() => {
		if (sentTo === undefined) return;
		const timer = setTimeout(() => setSentTo(undefined), SAID_FOR);
		return () => clearTimeout(timer);
	}, [sentTo]);

	const start = async (): Promise<void> => {
		if (shown || holding.pending) return;
		setSentTo(undefined);
		if (waits) return setShown(true);
		const held = await holding.run(() =>
			holdStill(
				t("notShown"),
				(open) =>
					new Promise((onLooked) => {
						setAsked((others) => [...others, { open, onLooked }]);
						setTimeout(() => onLooked(undefined), LONGEST_LOOK_MS);
					}),
			),
		);
		setAsked([]);
		if (held.kind !== "done") return;
		setStill(held.value);
		setDrawing({
			still: held.value.id,
			requestId: uuidv7(),
			marks: [],
			shows: "marks",
			sentence: "",
			session: open ?? null,
		});
		setShown(true);
	};
	useCommand(DrawCommand, start);

	const drop = (): void => {
		setShown(false);
		setStill(null);
		setDrawing(null);
	};
	const close = (): void => {
		if (drawing !== null && isBegun(drawing)) setShown(false);
		else drop();
	};
	const said = sentTo !== undefined ? t("sentTo", sentTo) : holding.error && t("failed", holding.error);
	return (
		<>
			{asked.map(({ open, onLooked }, index) => (
				// biome-ignore lint/suspicious/noArrayIndexKey: they are only ever added, and gone together.
				<LookInside key={index} notShown={t("notShown")} onLooked={onLooked} open={open} />
			))}
			<TitleBarItem id={drawingPlugin.id("button")}>
				<span className={styles.button}>
					{said ? <output className={styles.said}>{said}</output> : null}
					<IconButton
						aria-label={t(waits ? "drawAgain" : "draw")}
						data-page-drawing-button=""
						density="compact"
						hierarchy="tertiary"
						onClick={start}
						title={t(waits ? "drawAgain" : "draw")}
					>
						<DrawIcon />
					</IconButton>
					{waits ? <span aria-hidden className={styles.waiting} /> : null}
				</span>
			</TitleBarItem>
			{shown && still !== null && drawing !== null
				? createPortal(
						<DrawLayer
							drawing={drawing}
							onChange={(change) =>
								// A changed drawing is another message, so it gets an id of its own.
								setDrawing((now) => (now === null ? null : { ...now, ...change, requestId: uuidv7() }))
							}
							onClose={close}
							onSent={(session) => {
								drop();
								setSentTo(session);
							}}
							onThrowAway={drop}
							still={still}
						/>,
						document.body,
					)
				: null}
		</>
	);
}

/** Whether anything was drawn or written: else there is nothing to come back to. */
function isBegun({ marks, sentence }: Drawing): boolean {
	return marks.length > 0 || sentence.trim() !== "";
}

/** The session the page shows now, if it shows one. */
function useOpenSession(): SessionId | undefined {
	const route = useRoute();
	const workspace = route.kind === "target" ? route.target.workspace : undefined;
	const hold = useWorkspace(workspace, INFO);
	if (workspace === undefined || hold.kind !== "ready") return undefined;
	return hold.held.data.info.kind === SessionWorkspace.name ? sessionOf(workspace) : undefined;
}

/** A widget being looked into, and who waits for what is there. */
type AskedWidget = { readonly open: OpenWidget; readonly onLooked: (look: Look | undefined) => void };

/** The page as it is now. `look` looks into a widget open on it. */
async function holdStill(notShown: string, look: (open: OpenWidget) => Promise<Look | undefined>): Promise<StillPage> {
	// A menu the button was pressed in closes first.
	await new Promise((painted) => requestAnimationFrame(() => requestAnimationFrame(painted)));
	const { innerWidth: width, innerHeight: height } = window;
	const address = `${location.pathname}${location.search}`;
	// What is where, at the very moment the picture is of.
	const { parts, frames } = namedParts(document);
	const widgets = [...frames].flatMap(([frame, place]) => {
		const open = widgetIn(frame);
		if (open === undefined) return [];
		const { left, top } = frame.getBoundingClientRect();
		const corner = { left: left + frame.clientLeft, top: top + frame.clientTop };
		return [{ open, place, corner, looked: look(open) }];
	});
	const canvas = await pagePicture(
		notShown,
		async (frame) => (await widgets.find(({ open }) => open.frame === frame)?.looked)?.picture,
	);
	let all = parts;
	// From the last to the first, as what is put in moves what comes after it.
	for (const { open, place, corner, looked } of widgets.toReversed()) {
		const seen = await looked;
		if (seen === undefined) continue;
		const name = `widget "${seen.name.replaceAll('"', "'")}"`;
		all = withInside(all, { frame: place, corner, name, mark: open.widget, inside: seen.parts });
	}
	return { id: uuidv7(), address, width, height, picture: canvas.toDataURL("image/png"), parts: all };
}
