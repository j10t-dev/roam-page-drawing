// A picture of the page, drawn by the browser itself from a copy of the page's own elements and styles. No permission is
// asked and nothing outside the page can be in it. What a page may not read shows as an empty box, such as another site's
// frame. The copy is made in one go, so the page can move on while its picture is drawn. Also runs inside a widget
// (`look-inside.ts`), so it imports nothing.

const SVG = "http://www.w3.org/2000/svg";

/** The page as it showed in its window at one moment: a copy, which stays as it is while the page moves on. */
export type HeldPage = {
	readonly width: number;
	readonly height: number;
	/** The page's elements anew, with what is typed, drawn and scrolled to, without what lies far out of view. */
	readonly copy: HTMLElement;
	/** The empty box in `copy` for each frame, which the page can't look into. */
	readonly frames: ReadonlyMap<HTMLIFrameElement, HTMLElement>;
	/** What each canvas showed, in `copy`. */
	readonly canvases: ReadonlyMap<HTMLCanvasElement, HTMLCanvasElement>;
	/** What those pictures in `copy` show whose address only the page itself can use, and not fetch. */
	readonly ownPictures: ReadonlyMap<HTMLImageElement, HTMLCanvasElement>;
	/** The colour behind everything. */
	readonly backdrop: string;
	readonly fontSize: string;
	/** What the page's script wrote into the style of its root. */
	readonly rootStyle: string;
};

/** What stands still in a held page, wherever it is shown. */
export const STANDS_STILL =
	"*, *::before, *::after { animation: none !important; transition: none !important; caret-color: transparent !important }";

/** The page as it shows in its window now. */
export function heldPage(): HeldPage {
	const page = document.documentElement;
	// The whole window, its own scroll bar included: a widget as wide as its frame.
	const { innerWidth: width, innerHeight: height } = window;
	const shown = document.scrollingElement ?? page;
	const found: Found = { frames: new Map(), canvases: new Map(), ownPictures: new Map(), sticking: [] };
	const size = { width: `${shown.clientWidth}px`, height: `${shown.clientHeight}px` };
	const copy = copyOf(page, found) as HTMLElement;
	setStyle(copy, { display: "block", ...size });
	holdStuck(found.sticking);
	return {
		width,
		height,
		copy,
		...found,
		backdrop: backdrop(),
		fontSize: getComputedStyle(page).fontSize,
		rootStyle: page.style.cssText,
	};
}

/** The picture of the page as it shows now, with `notShown` written on each box it can't look into. */
export async function pagePicture(notShown: string): Promise<HTMLCanvasElement> {
	return pictureOf(heldPage(), { notShown, styles: new PageStyles() });
}

/**
 * The picture of `held`, with `notShown` written on each box it can't look into. `inside` gives the picture a frame's own
 * page made of itself, as a data address, if it did: it is put into `held.copy` as it comes.
 */
export async function pictureOf(
	held: HeldPage,
	{
		notShown,
		styles,
		inside = async () => undefined,
	}: {
		readonly notShown: string;
		readonly styles: PageStyles;
		readonly inside?: (frame: HTMLIFrameElement) => Promise<string | undefined>;
	},
): Promise<HTMLCanvasElement> {
	const { width, height } = held;
	const [written] = await Promise.all([
		styles.settled({ width, height }),
		drawEmptyAnew(held.canvases),
		...[...held.frames].map(async ([frame, box]) => {
			const picture = await inside(frame);
			if (picture === undefined) box.dataset.notShown = "";
			else box.replaceWith(pictureInPlace(frame, picture, box.style));
		}),
	]);
	// The copy itself may be on the screen.
	const copy = held.copy.cloneNode(true) as HTMLElement;
	await holdPictures(held, copy);

	// A document of its own: the page's rules against styles written into it don't reach there.
	const drawn = new Document();
	const svg = drawn.createElementNS(SVG, "svg");
	// What the styles look for on the page's root: the colour scheme, the language.
	for (const { name, value } of copy.attributes) svg.setAttribute(name, name === "style" ? held.rootStyle : value);
	svg.setAttribute("width", String(width));
	svg.setAttribute("height", String(height));
	const style = drawn.createElementNS(SVG, "style");
	style.textContent = `${written}
		${STANDS_STILL}
		[data-not-shown]::after { content: ${JSON.stringify(notShown)} }
		svg:root { font-size: ${held.fontSize} }`;
	const frame = drawn.createElementNS(SVG, "foreignObject");
	frame.setAttribute("width", "100%");
	frame.setAttribute("height", "100%");
	frame.append(copy);
	svg.append(style, frame);

	const picture = new Image();
	picture.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(withoutControls(new XMLSerializer().serializeToString(svg)))}`;
	await picture.decode();
	// A browser calls it ready before the pictures in its styles are in, which then come one by one.
	if (written.includes("data:image")) await untilQuiet(smallLooks(picture, { width, height }), WAITS);
	const canvas = Object.assign(document.createElement("canvas"), sizeOfPicture({ width, height }));
	const pen = canvas.getContext("2d");
	if (pen === null) throw new Error("This browser gave no canvas to draw on.");
	pen.fillStyle = held.backdrop;
	pen.fillRect(0, 0, canvas.width, canvas.height);
	pen.drawImage(picture, 0, 0, canvas.width, canvas.height);
	return canvas;
}

/** Sharper, or longer, than this only makes the picture bigger: models scale it down. */
const SHARPEST = 2;
const MOST_PIXELS = 2400;

/** How large the picture of a page of `width` × `height` is. */
export function sizeOfPicture({ width, height }: { readonly width: number; readonly height: number }): {
	readonly width: number;
	readonly height: number;
} {
	const scale = Math.min(devicePixelRatio, SHARPEST, MOST_PIXELS / Math.max(width, height));
	return { width: Math.round(width * scale), height: Math.round(height * scale) };
}

/** How long nothing more may appear in a drawing before it counts as whole, and how long is waited for that at most. */
const WAITS = { quietMs: 120, longestMs: 2500 };

/** Looks again and again until what `look` gives has stayed the same for `quietMs`, or `longestMs` are over. */
export async function untilQuiet(
	look: () => Uint32Array,
	{ quietMs, longestMs }: { readonly quietMs: number; readonly longestMs: number },
): Promise<void> {
	const started = performance.now();
	let quietSince = started;
	let before = look();
	while (performance.now() - started < longestMs && performance.now() - quietSince < quietMs) {
		await new Promise((waited) => setTimeout(waited, 30));
		const now = look();
		if (now.some((pixel, index) => pixel !== before[index])) quietSince = performance.now();
		before = now;
	}
}

/** What `drawing` shows each time it is looked at, a quarter as large: enough to see that something came in. */
function smallLooks(
	drawing: HTMLImageElement,
	{ width, height }: { readonly width: number; readonly height: number },
): () => Uint32Array {
	const small = document.createElement("canvas");
	small.width = Math.ceil(width / 4);
	small.height = Math.ceil(height / 4);
	const pen = small.getContext("2d", { willReadFrequently: true });
	return () => {
		if (pen === null) return new Uint32Array();
		pen.clearRect(0, 0, small.width, small.height);
		pen.drawImage(drawing, 0, 0, small.width, small.height);
		return new Uint32Array(pen.getImageData(0, 0, small.width, small.height).data.buffer);
	};
}

/** The colour behind everything on the page: its own, or the browser's where it sets none, as most widgets do. */
function backdrop(): string {
	const own = [document.body, document.documentElement]
		.map((element) => getComputedStyle(element).backgroundColor)
		.find((colour) => colour !== "rgba(0, 0, 0, 0)" && colour !== "transparent");
	if (own !== undefined) return own;
	const probe = document.createElement("span");
	probe.style.backgroundColor = "Canvas";
	document.body.append(probe);
	const colour = getComputedStyle(probe).backgroundColor;
	probe.remove();
	return colour;
}

/**
 * Draws what those of `canvases` show that read as empty, once they are drawn anew, into their copies. A 3D program that
 * doesn't keep its drawing can be read only until the browser has shown it, and draws again when its canvas changes size.
 * So each is made a pixel lower, read right after the program has seen that, and given its size back.
 */
async function drawEmptyAnew(canvases: HeldPage["canvases"]): Promise<void> {
	await Promise.all(
		[...canvases]
			.filter(([live, copy]) => live.clientHeight > 1 && isEmpty(copy))
			.map(([live, copy]) => drawnAtNewSize(live, () => paintOnto(copy, live))),
	);
}

/** Calls `read` once the program of `canvas` has drawn it a pixel lower. */
function drawnAtNewSize(canvas: HTMLCanvasElement, read: () => void): Promise<void> {
	const written = canvas.getAttribute("style");
	return new Promise((resolve) => {
		const look = (): void => {
			clearTimeout(unseen);
			// Made after the program's own observer, so called after it, with its drawing not yet shown and gone.
			if (!isEmpty(canvas)) read();
			observer.disconnect();
			if (written === null) canvas.removeAttribute("style");
			else canvas.style.cssText = written;
			resolve();
		};
		const observer = new ResizeObserver(look);
		// A page in a tab nobody sees is told of no size.
		const unseen = setTimeout(look, UNSEEN_MS);
		setStyle(canvas, { "min-height": "0", "max-height": `${canvas.clientHeight - 1}px` });
		observer.observe(canvas);
	});
}

const UNSEEN_MS = 500;

/** Whether every dot of `canvas` is alike and without colour: as one nothing was drawn on, or a 3D drawing once shown. */
function isEmpty(canvas: HTMLCanvasElement): boolean {
	const small = document.createElement("canvas");
	small.width = small.height = 32;
	const pen = small.getContext("2d", { willReadFrequently: true });
	if (pen === null || canvas.width === 0 || canvas.height === 0) return false;
	pen.drawImage(canvas, 0, 0, small.width, small.height);
	try {
		const { data } = pen.getImageData(0, 0, small.width, small.height);
		return data.every((value, at) => value === (at % 4 === 3 ? data[3] : 0));
	} catch {
		// It shows another site's picture, which a page may show but not read.
		return false;
	}
}

/** What only the live page knows and a copy doesn't, as it is found on the way through the page. */
type Found = {
	readonly frames: Map<HTMLIFrameElement, HTMLElement>;
	readonly canvases: Map<HTMLCanvasElement, HTMLCanvasElement>;
	readonly ownPictures: Map<HTMLImageElement, HTMLCanvasElement>;
	readonly sticking: { readonly live: HTMLElement; readonly copy: HTMLElement }[];
};

/** What a picture has no use for; a menu on its way out is as good as gone. */
const LEFT_OUT = "script, link, style, noscript, template, [data-ending-style]";

/** A copy of `live` with what only the live one has written into it: what is typed, drawn and scrolled to. */
function copyOf(live: Node, found: Found): Node | undefined {
	if (!(live instanceof Element)) return live instanceof Text ? live.cloneNode() : undefined;
	if (live.matches(LEFT_OUT)) return undefined;
	if (live instanceof HTMLIFrameElement) {
		const box = emptyBox(live);
		found.frames.set(live, box);
		return box;
	}
	if (live instanceof HTMLVideoElement || (live instanceof HTMLElement && live.shadowRoot !== null)) {
		const box = emptyBox(live);
		box.dataset.notShown = "";
		return box;
	}
	const copy = live.cloneNode() as Element;
	if (copy instanceof HTMLCanvasElement && live instanceof HTMLCanvasElement) {
		setStyle(copy, sizeOf(live));
		paintOnto(copy, live);
		found.canvases.set(live, copy);
		return copy;
	}
	if (live instanceof HTMLInputElement) {
		copy.setAttribute("value", live.value);
		copy.toggleAttribute("checked", live.checked);
	}
	if (live instanceof HTMLOptionElement) copy.toggleAttribute("selected", live.selected);
	if (live instanceof HTMLTextAreaElement) {
		copy.textContent = live.value;
		return copy;
	}
	if (live instanceof HTMLImageElement && copy instanceof HTMLImageElement) {
		// It is loaded, and has to be there at once.
		copy.removeAttribute("loading");
		copy.decoding = "sync";
		if (live.currentSrc.startsWith("blob:")) found.ownPictures.set(copy, drawn(live));
	}
	if (!(live instanceof HTMLElement && copy instanceof HTMLElement)) {
		appendCopies(live, copy, found);
		return copy;
	}
	const style = getComputedStyle(live);
	// Nothing of it shows; but a drawing in it may be used elsewhere by its name, and a hidden choice be the chosen one.
	if (
		style.display === "none" &&
		!(live instanceof HTMLOptionElement) &&
		live.querySelector("svg[id], svg [id]") === null
	)
		return copy;
	// A browser leaves out what is far from the window, and a copy it hasn't laid out yet is. It has guessed how high
	// that is, and what is in view stands where the guesses put it.
	if (style.contentVisibility === "auto") {
		const { top, bottom, height } = live.getBoundingClientRect();
		setStyle(copy, { "content-visibility": "visible", "box-sizing": "border-box", height: `${height}px` });
		if (bottom < -NEAR_VIEW || top > innerHeight + NEAR_VIEW) return copy;
	}
	if (style.position === "sticky") found.sticking.push({ live, copy });
	const scroll = scrollOf(live, style);
	if (scroll !== undefined) setStyle(copy, { overflow: "clip", ...scroll.bar });
	appendCopies(live, copy, found);
	if (scroll?.moved !== undefined)
		for (const child of copy.children) if (child instanceof HTMLElement) setStyle(child, { translate: scroll.moved });
	return copy;
}

/** How far outside the window something can lie and still reach into it, as a shadow does. */
const NEAR_VIEW = 100;

function appendCopies(live: Element, copy: Element, found: Found): void {
	for (const child of live.childNodes) {
		const childCopy = copyOf(child, found);
		if (childCopy !== undefined) copy.append(childCopy);
	}
}

/**
 * Puts the copy of each thing that sticks where the live one is held: that far from where it would stand. All are let go
 * together for the measuring and put back at once, so that the page is laid out anew once and not for each.
 */
function holdStuck(sticking: Found["sticking"]): void {
	if (sticking.length === 0) return;
	const held = sticking.map(({ live }) => live.getBoundingClientRect());
	const written = sticking.map(({ live }) => live.getAttribute("style"));
	for (const { live } of sticking) setStyle(live, { position: "relative", inset: "auto" });
	const moved = sticking.map(({ live }, index) => {
		const free = live.getBoundingClientRect();
		return { x: (held[index]?.left ?? 0) - free.left, y: (held[index]?.top ?? 0) - free.top };
	});
	for (const [index, { live }] of sticking.entries()) {
		const before = written[index] ?? null;
		if (before === null) live.removeAttribute("style");
		else live.style.cssText = before;
	}
	for (const [index, { live, copy }] of sticking.entries()) {
		// What it stands in may stick too, and takes it along.
		const around = sticking.findLastIndex((other, place) => place < index && other.live.contains(live));
		const along = moved[around] ?? { x: 0, y: 0 };
		const { x, y } = moved[index] ?? along;
		setStyle(copy, { position: "relative", inset: "auto", left: `${x - along.x}px`, top: `${y - along.y}px` });
	}
}

/** What `image` shows, for one whose address only the page itself can use, and not fetch. */
function drawn(image: HTMLImageElement): HTMLCanvasElement {
	const canvas = document.createElement("canvas");
	canvas.width = image.naturalWidth;
	canvas.height = image.naturalHeight;
	canvas.getContext("2d")?.drawImage(image, 0, 0);
	return canvas;
}

/** How far `live` is scrolled, as a move of its content, and the room its scroll bar takes. Nothing if it can't scroll. */
function scrollOf(
	live: HTMLElement,
	style: CSSStyleDeclaration,
): { readonly moved?: string; readonly bar: Record<string, string> } | undefined {
	const isPage = live === document.documentElement;
	if (!isPage && !/auto|scroll|hidden/.test(`${style.overflowX} ${style.overflowY}`)) return undefined;
	const [scrollLeft, scrollTop] = isPage ? [scrollX, scrollY] : [live.scrollLeft, live.scrollTop];
	const moved = scrollLeft === 0 && scrollTop === 0 ? {} : { moved: `${-scrollLeft}px ${-scrollTop}px` };
	// The page's own bar is beside it, and not in its width.
	if (isPage) return { ...moved, bar: {} };
	const borders = Number.parseFloat(style.borderLeftWidth) + Number.parseFloat(style.borderRightWidth);
	const bar = live.offsetWidth - live.clientWidth - borders;
	return {
		...moved,
		bar: bar >= 1 ? { "padding-right": `${Number.parseFloat(style.paddingRight) + bar}px` } : {},
	};
}

/** A striped box in the place of `live`, as large, with its styles. */
function emptyBox(live: HTMLElement): HTMLElement {
	return striped(live, sizeOf(live));
}

function striped(element: HTMLElement, size: Readonly<Record<string, string>>): HTMLElement {
	const box = inPlaceOf(element, "div");
	setStyle(box, {
		...size,
		display: "grid",
		"place-content": "center",
		background: "repeating-linear-gradient(45deg, #8883 0 8px, #8881 8px 16px)",
		color: "#999",
		font: "16px sans-serif",
	});
	return box;
}

/** The picture at the data address `source` in the place of `element`, as large as `size` says. */
function pictureInPlace(element: HTMLElement, source: string, size: CSSStyleDeclaration): HTMLElement {
	const picture = inPlaceOf(element, "img");
	setStyle(picture, { "box-sizing": "border-box", width: size.width, height: size.height });
	picture.setAttribute("src", source);
	return picture;
}

/** A new `tag` with the attributes and styles of `element`. */
function inPlaceOf(element: HTMLElement, tag: "div" | "img"): HTMLElement {
	const box = document.createElement(tag);
	for (const { name, value } of element.attributes)
		if (!["src", "srcdoc", "style"].includes(name)) box.setAttribute(name, value);
	box.style.cssText = element.style.cssText;
	return box;
}

function sizeOf(live: HTMLElement): Record<string, string> {
	return { "box-sizing": "border-box", width: `${live.offsetWidth}px`, height: `${live.offsetHeight}px` };
}

/** Draws on `copy` what `live` shows. */
function paintOnto(copy: HTMLCanvasElement, live: HTMLCanvasElement): void {
	if (live.width > 0 && live.height > 0) copy.getContext("2d")?.drawImage(live, 0, 0, copy.width, copy.height);
}

function drawingOf(canvas: HTMLCanvasElement): string {
	try {
		return canvas.width === 0 || canvas.height === 0 ? "" : canvas.toDataURL();
	} catch {
		// It shows another site's picture, which a page may show but not read.
		return "";
	}
}

/** Puts what each picture and canvas shows into `copy` itself, a copy of the held one: a drawing loads nothing from outside. */
async function holdPictures(held: HeldPage, copy: HTMLElement): Promise<void> {
	// By place, before any of them is replaced.
	const canvases = [...copy.querySelectorAll("canvas")];
	const images = [...copy.querySelectorAll("img")];
	for (const [index, canvas] of [...held.copy.querySelectorAll("canvas")].entries()) {
		const source = drawingOf(canvas);
		const box = source === "" ? striped(canvas, {}) : pictureInPlace(canvas, source, canvas.style);
		if (source === "") box.dataset.notShown = "";
		canvases[index]?.replaceWith(box);
	}
	await Promise.all(
		[...held.copy.querySelectorAll("img")].map(async (image, index) => {
			const picture = images[index];
			const own = held.ownPictures.get(image);
			const source = own === undefined ? image.getAttribute("src") : drawingOf(own);
			picture?.removeAttribute("srcset");
			if (source === null || source === "") return;
			const isHeld = source.startsWith("data:");
			picture?.setAttribute(
				"src",
				isHeld ? source : ((await dataAddress(new URL(source, document.baseURI).href)) ?? ""),
			);
		}),
	);
}

/** The styles of the page, each read from the server once and kept: what a picture needs of them is then there at once. */
export class PageStyles {
	readonly #written = new WeakMap<CSSStyleSheet, Promise<string>>();
	readonly #addresses = new Map<string, Promise<string | undefined>>();
	readonly #copies = new WeakMap<CSSStyleSheet, CSSStyleSheet>();

	/** Reads what isn't read yet, for a page that may soon be held. */
	async readAhead(): Promise<void> {
		const unread = sheetsOfPage().filter((sheet) => sheet.href !== null && !this.#copies.has(sheet));
		if (unread.length === 0) return;
		await Promise.all(
			unread.map(async (sheet) => {
				const copy = new CSSStyleSheet({ baseURL: sheet.href ?? document.baseURI });
				await copy.replace(await this.#writtenIn(sheet));
				this.#copies.set(sheet, copy);
			}),
		);
		await this.settled({ width: innerWidth, height: innerHeight });
	}

	/**
	 * The page's sheets for a shadow root, which has none of the page's own. One not read yet is as the browser tells it,
	 * without some of the values that came from a variable.
	 */
	forShadow(): CSSStyleSheet[] {
		return sheetsOfPage().map((sheet) => {
			// The page itself has it as an object, not as an element, and can share it.
			if (sheet.ownerNode === null) return sheet;
			const read = this.#copies.get(sheet);
			if (read !== undefined) return read;
			const told = new CSSStyleSheet({ baseURL: sheet.href ?? document.baseURI });
			told.replaceSync(rulesOf(sheet).join("\n"));
			return told;
		});
	}

	/**
	 * The rules of all sheets as they were written: a browser's own account of them loses values that came from a
	 * variable. Conditions on the window or the device are settled as they are now, as a picture has neither.
	 */
	async settled(shownIn: { readonly width: number; readonly height: number }): Promise<string> {
		const texts = await Promise.all(sheetsOfPage().map((sheet) => this.#settledText(sheet, shownIn)));
		return texts.join("\n");
	}

	async #settledText(
		sheet: CSSStyleSheet,
		shownIn: { readonly width: number; readonly height: number },
	): Promise<string> {
		const written = await this.#writtenIn(sheet);
		const settled = written.replace(/@media\s*([^{]+)\{/g, (_rule, condition: string) =>
			matchMedia(condition.trim()).matches ? "@media all {" : "@media not all {",
		);
		const fonts = inPixels(settled, shownIn).replace(/@font-face\s*\{[^}]*\}/g, (face) =>
			isInUse(face) ? face : "",
		);
		const outside = new Set(
			[...fonts.matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/g)].flatMap(([, address]) => address ?? []),
		);
		const held = await Promise.all(
			[...outside]
				.filter((address) => !/^(data:|#)/.test(address))
				.map(
					async (address) =>
						[address, await this.#dataAddress(new URL(address, sheet.href ?? document.baseURI).href)] as const,
				),
		);
		return held.reduce((text, [address, data]) => text.replaceAll(address, data ?? "data:,"), fonts);
	}

	/** The text of `sheet`: of one from the server as it came, and of one in the page as it is now. */
	#writtenIn(sheet: CSSStyleSheet): Promise<string> {
		if (sheet.href === null) return writtenIn(sheet);
		const known = this.#written.get(sheet);
		if (known !== undefined) return known;
		const reading = writtenIn(sheet).catch(() => {
			// With the server away: as the browser tells it, and asked for again the next time.
			this.#written.delete(sheet);
			return rulesOf(sheet).join("\n");
		});
		this.#written.set(sheet, reading);
		return reading;
	}

	/** What a style takes from `address`, as a data address; nothing if it can't be read. */
	#dataAddress(address: string): Promise<string | undefined> {
		const known = this.#addresses.get(address);
		if (known !== undefined) return known;
		const reading = dataAddress(address);
		this.#addresses.set(address, reading);
		void reading.then((data) => data === undefined && this.#addresses.delete(address));
		return reading;
	}
}

function sheetsOfPage(): CSSStyleSheet[] {
	return [...document.styleSheets, ...document.adoptedStyleSheets];
}

/** The rules of `sheet` as the browser tells them; none for one of another site that it doesn't let be read. */
function rulesOf(sheet: CSSStyleSheet): string[] {
	try {
		return [...sheet.cssRules].map(({ cssText }) => cssText);
	} catch {
		return [];
	}
}

/** The text of `sheet`. Nothing for one of another site that it doesn't let be read. */
async function writtenIn(sheet: CSSStyleSheet): Promise<string> {
	const { href, ownerNode } = sheet;
	if (href === null) {
		const written = ownerNode instanceof HTMLStyleElement ? (ownerNode.textContent ?? "") : "";
		// A script may have added rules to it, which its text doesn't say.
		const plain = new CSSStyleSheet();
		plain.replaceSync(written);
		const known = new Set([...plain.cssRules].map(({ cssText }) => cssText));
		const added = [...sheet.cssRules].map(({ cssText }) => cssText).filter((rule) => !known.has(rule));
		return [written, ...added].join("\n");
	}
	if (new URL(href).origin === self.origin) return (await readAgain(href)).text();
	return readAgain(href).then(
		(answer) => answer.text(),
		() => "",
	);
}

/**
 * `styles` with each length that is a share of the window in pixels. In a picture drawn larger or smaller than the
 * window, such a length would be a share of the picture.
 */
export function inPixels(
	styles: string,
	{ width, height }: { readonly width: number; readonly height: number },
): string {
	const sides = {
		w: width,
		i: width,
		h: height,
		b: height,
		min: Math.min(width, height),
		max: Math.max(width, height),
	};
	return styles.replace(
		/(?<![\w#.-])(-?(?:\d+\.?\d*|\.\d+))[sld]?v(min|max|[whib])\b/g,
		(_length, share: string, side: keyof typeof sides) => `${(Number(share) * sides[side]) / 100}px`,
	);
}

/** Whether the page shows text in the font `face` declares: only those are worth carrying along. */
function isInUse(face: string): boolean {
	const said = (property: string): string =>
		new RegExp(`${property}\\s*:\\s*["']?([^;"'}]+)`).exec(face)?.[1]?.trim() ?? "normal";
	return [...document.fonts].some(
		({ status, family, style }) =>
			status === "loaded" && family.replaceAll(/["']/g, "") === said("font-family") && style === said("font-style"),
	);
}

/**
 * What is at `address`, as a data address; nothing if it can't be read. Only asked for where it may be: a widget that is
 * refused one would report that as a fault of its own.
 */
async function dataAddress(address: string): Promise<string | undefined> {
	const { protocol, origin } = new URL(address);
	if (protocol !== "https:" && (protocol === "blob:" || origin !== self.origin)) return undefined;
	try {
		const content = await (await readAgain(address)).blob();
		return await new Promise((resolve, reject) => {
			const reader = new FileReader();
			reader.onload = () => resolve(String(reader.result));
			reader.onerror = () => reject(reader.error);
			reader.readAsDataURL(content);
		});
	} catch {
		return undefined;
	}
}

async function readAgain(address: string): Promise<Response> {
	const answer = await fetch(address);
	if (!answer.ok) throw new Error(`The page’s own file ${new URL(address).pathname} couldn’t be read again.`);
	return answer;
}

/** By property and not as one text: the page's rules forbid a style attribute, not its script. */
function setStyle(element: HTMLElement, values: Readonly<Record<string, string>>): void {
	for (const [property, value] of Object.entries(values)) element.style.setProperty(property, value, "important");
}

/** `text` without the characters an SVG can't hold, which a terminal's output may have. */
function withoutControls(text: string): string {
	// biome-ignore lint/suspicious/noControlCharactersInRegex: they are what it takes out.
	return text.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "");
}
