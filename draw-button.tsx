// The button every page has in its title bar: it holds the page still and opens the drawing on it, or opens the drawing
// that waits to be sent.

import { IconButton } from "@earendil-works/elanor-react";
import { nullable, type SessionId, sessionOf, uuidv7 } from "@earendil-works/pi-roam/v1";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	type Command,
	createPortal,
	DrawIcon,
	slotOf,
	useAction,
	useCommand,
	useHost,
	useMessages,
	usePageSlot,
	useRegistry,
	useWorkspace,
} from "@earendil-works/pi-roam/v1/web";
import { TitleBarItem } from "@earendil-works/pi-roam/v1/web/chrome";
import { useRoute } from "@earendil-works/pi-roam/v1/web/kit";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { type CanvasReader, CanvasReaders, type DrawnAt } from "./contract.web.ts";
import styles from "./draw-layer.module.css";
import { DrawLayer } from "./draw-layer.tsx";
import { Drawing, marksAmong, type StillGround, StillPage } from "./drawing.ts";
import { drawnUnder } from "./held-canvases.ts";
import type { HeldCopy } from "./held-copy.tsx";
import { isBlank } from "./marks.ts";
import { messages } from "./messages.ts";
import { LONGEST_LOOK_MS, type Look, LookInside, type OpenWidget, widgetIn } from "./open-widgets.tsx";
import { namedParts, withInside } from "./page-parts.ts";
import { heldPage, PageStyles, pictureOf } from "./page-picture.ts";
import { canvasOf, fileOf } from "./paint.ts";
import { painted } from "./painted.ts";
import type { Part } from "./part.ts";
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

/** A page held just now: what there is to draw on, before its picture is there and after. */
type Holding = {
	readonly ground: StillGround;
	readonly copy: HeldCopy;
	readonly widgets: readonly HeldWidget[];
	readonly drawnAt: DrawnAt;
	readonly picture?: HTMLCanvasElement;
	/** Why the picture couldn't be drawn. */
	readonly noPicture?: string;
};

/** The button, and the drawing while it is open. */
export function DrawButton(): ReactNode {
	const { t } = useMessages(messages);
	const open = useOpenSession();
	const [still, setStill] = usePageSlot(StillSlot);
	const stillSlot = slotOf(useHost(), StillSlot);
	/** The page whose picture is too large for the browser to keep. */
	const [notKept, setNotKept] = useState<string>();
	const [drawing, setDrawing] = usePageSlot(DrawingSlot);
	const [shown, setShown] = useState(false);
	const [sending, setSending] = useState<string>();
	const [sentTo, setSentTo] = useState<string>();
	const [holding, setHolding] = useState<Holding>();
	const picturing = useAction();
	const [asked, setAsked] = useState<readonly AskedWidget[]>([]);
	const [pageStyles] = useState(() => new PageStyles());
	const canvasReaders = useRegistry(CanvasReaders);
	const ground = holding?.ground ?? still ?? undefined;
	const kept = useKeptPicture(shown && holding === undefined ? still?.picture : undefined);
	// Another tab may have held another page still since. And one with nothing on it is not worth an old page.
	const waits = ground !== undefined && drawing?.still === ground.id && isBegun(drawing);
	/** The page on which is drawn now: its picture may only come once it was thrown away. */
	const current = useRef<string>(undefined);

	useEffect(() => {
		if (sentTo === undefined) return;
		const timer = setTimeout(() => setSentTo(undefined), SAID_FOR);
		return () => clearTimeout(timer);
	}, [sentTo]);
	// It is kept for a reload only once its picture is there, and not at all where the browser has no room for that.
	const isAtRisk = sending !== undefined || (waits && (ground.id !== still?.id || ground.id === notKept));
	useEffect(() => {
		if (!isAtRisk) return;
		const ask = (event: BeforeUnloadEvent): void => event.preventDefault();
		addEventListener("beforeunload", ask);
		return () => removeEventListener("beforeunload", ask);
	}, [isAtRisk]);
	// Once the page itself is through with its start.
	useEffect(() => whenIdle(() => void pageStyles.readAhead()), [pageStyles]);

	const drop = (): void => {
		current.current = undefined;
		setShown(false);
		setSending(undefined);
		setHolding(undefined);
		setStill(null);
		setDrawing(null);
	};
	const start = async (): Promise<void> => {
		if (shown) return;
		if (waits) {
			setSentTo(undefined);
			return setShown(true);
		}
		// Else at once: anything set or waited for before would change the page a person pressed it on.
		if (isMenuOpen()) await menusClosed();
		const held = await picturing.overlap(() =>
			holdStill(
				pageStyles,
				[...(canvasReaders?.values() ?? [])].map(({ value }) => value),
			),
		);
		setSentTo(undefined);
		if (held.kind !== "done") return;
		const { ground } = held.value;
		current.current = ground.id;
		setDrawing({
			still: ground.id,
			requestId: uuidv7(),
			marks: [],
			shows: "marks",
			sentence: "",
			session: open ?? null,
		});
		setShown(true);
		await takePicture(held.value);
	};
	/** Draws the picture of a page that can be drawn on already, and keeps both. */
	const takePicture = async ({ ground, copy, widgets, drawnAt }: Holding): Promise<void> => {
		setHolding({ ground, copy, widgets, drawnAt });
		const looks = widgets.map(
			({ open }) =>
				new Promise<Look | undefined>((onLooked) => {
					setAsked((others) => [...others, { key: uuidv7(), still: ground.id, open, onLooked }]);
					setTimeout(() => onLooked(undefined), LONGEST_LOOK_MS);
				}),
		);
		// What can be drawn on is on the screen first.
		await painted();
		const pictured = await picturing.overlap(async () => {
			const picture = await pictureOf(copy.held, {
				notShown: t("notShown"),
				styles: pageStyles,
				inside: async (frame) => (await looks[widgets.findIndex(({ open }) => open.frame === frame)])?.picture,
			});
			return { picture, parts: withWidgets(ground.parts, widgets, await Promise.all(looks)) };
		});
		setAsked((all) => all.filter(({ still }) => still !== ground.id));
		if (current.current !== ground.id) return;
		if (pictured.kind !== "done")
			return setHolding({ ground, copy, widgets, drawnAt, noPicture: t("failed", pictured.error) });
		const { picture, parts } = pictured.value;
		setDrawing((now) => now && { ...now, marks: marksAmong(parts, { marks: now.marks, before: ground.parts }) });
		setHolding({ ground: { ...ground, parts }, copy, widgets, drawnAt, picture });
		const address = await dataAddressOf(picture);
		if (current.current === ground.id && !stillSlot.set({ ...ground, parts, picture: address }))
			setNotKept(ground.id);
	};
	useCommand(DrawCommand, start);

	const close = (): void => {
		if (drawing !== null && isBegun(drawing)) setShown(false);
		else drop();
	};
	const said = ((): string | undefined => {
		if (sending !== undefined) return t("sendingTo", sending);
		if (sentTo !== undefined) return t("sentTo", sentTo);
		return picturing.error && t("failed", picturing.error);
	})();
	return (
		<>
			{asked.map(({ key, open, onLooked }) => (
				<LookInside key={key} notShown={t("notShown")} onLooked={onLooked} open={open} />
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
						// A part of the page may have come with styles of its own since.
						onPointerEnter={() => void pageStyles.readAhead()}
						title={t(waits ? "drawAgain" : "draw")}
					>
						<DrawIcon />
					</IconButton>
					{waits && sending === undefined ? <span aria-hidden className={styles.waiting} /> : null}
				</span>
			</TitleBarItem>
			{shown && ground !== undefined && drawing !== null
				? createPortal(
						<DrawLayer
							copy={holding?.copy}
							drawnAt={holding?.drawnAt}
							drawing={drawing}
							onChange={(change) =>
								// A changed drawing is another message, so it gets an id of its own.
								setDrawing((now) => (now === null ? null : { ...now, ...change, requestId: uuidv7() }))
							}
							onClose={close}
							noPicture={
								holding === undefined ? kept.noPicture && t("failed", kept.noPicture) : holding.noPicture
							}
							onSending={(session) => {
								setSending(session);
								// Once more, where it couldn't be drawn.
								if (session !== undefined && holding?.noPicture !== undefined) void takePicture(holding);
							}}
							onSent={(session) => {
								drop();
								setSentTo(session);
							}}
							onThrowAway={drop}
							picture={holding === undefined ? kept.picture : holding.picture}
							still={ground}
						/>,
						document.body,
					)
				: null}
		</>
	);
}

/** The kept picture at the data address `address`, once it can be drawn, or why it can't. */
function useKeptPicture(address: string | undefined): Pick<Holding, "picture" | "noPicture"> {
	const [kept, setKept] = useState<Pick<Holding, "picture" | "noPicture">>({});
	useEffect(() => {
		if (address === undefined) return;
		let wanted = true;
		const image = new Image();
		image.src = address;
		image.decode().then(
			() => {
				if (!wanted) return;
				const pen = canvasOf(image.naturalWidth, image.naturalHeight);
				pen.drawImage(image, 0, 0);
				setKept({ picture: pen.canvas });
			},
			(error) => wanted && setKept({ noPicture: String(error) }),
		);
		return () => {
			wanted = false;
			setKept({});
		};
	}, [address]);
	return kept;
}

async function dataAddressOf(picture: HTMLCanvasElement): Promise<string> {
	const file = await fileOf(picture, "image/png");
	return new Promise((resolve, reject) => {
		const reader = new FileReader();
		reader.onload = () => resolve(String(reader.result));
		reader.onerror = () => reject(reader.error);
		reader.readAsDataURL(file);
	});
}

/** Calls `act` once the browser has nothing else to do; the returned function takes it back. */
function whenIdle(act: () => void): () => void {
	// Safari has no idle callbacks.
	if (typeof requestIdleCallback === "undefined") {
		const timer = setTimeout(act, 2000);
		return () => clearTimeout(timer);
	}
	const idle = requestIdleCallback(act, { timeout: 10_000 });
	return () => cancelIdleCallback(idle);
}

function isMenuOpen(): boolean {
	return document.querySelector('[role="menu"], [role="listbox"]') !== null;
}

/** A menu the button was pressed in closes first. */
async function menusClosed(): Promise<void> {
	await new Promise((closed) => requestAnimationFrame(() => requestAnimationFrame(closed)));
}

/** Whether anything was drawn or written: else there is nothing to come back to. */
function isBegun({ marks, sentence }: Drawing): boolean {
	return marks.some((mark) => !isBlank(mark)) || sentence.trim() !== "";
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
type AskedWidget = {
	readonly key: string;
	/** The id of the page it is open on. */
	readonly still: string;
	readonly open: OpenWidget;
	readonly onLooked: (look: Look | undefined) => void;
};

/** A widget open on a held page: its place among the page's parts, and where its own page begins. */
type HeldWidget = {
	readonly open: OpenWidget;
	readonly place: number;
	readonly corner: { readonly left: number; readonly top: number };
};

/** The page as it is now: what it shows and what is where, both of the very same moment. */
function holdStill(pageStyles: PageStyles, readers: readonly CanvasReader[]): Holding {
	const { parts, frames, canvases } = namedParts(document);
	const held = heldPage();
	const widgets = [...frames].flatMap(([frame, place]) => {
		const open = widgetIn(frame);
		if (open === undefined) return [];
		const { left, top } = frame.getBoundingClientRect();
		return [{ open, place, corner: { left: left + frame.clientLeft, top: top + frame.clientTop } }];
	});
	const address = `${location.pathname}${location.search}`;
	const ground = { id: uuidv7(), address, width: held.width, height: held.height, parts };
	return { ground, copy: { held, pageStyles }, widgets, drawnAt: drawnUnder(canvases, readers) };
}

/** `parts` with what the `looks` into `widgets`, one each, found in them. */
function withWidgets(
	parts: readonly Part[],
	widgets: readonly HeldWidget[],
	looks: readonly (Look | undefined)[],
): Part[] {
	let all = [...parts];
	// From the last to the first, as what is put in moves what comes after it.
	for (const [index, { open, place, corner }] of [...widgets.entries()].toReversed()) {
		const seen = looks[index];
		if (seen === undefined) continue;
		const name = `widget "${seen.name.replaceAll('"', "'")}"`;
		all = withInside(all, { frame: place, corner, name, mark: open.widget, inside: seen.parts });
	}
	return all;
}
