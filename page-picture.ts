// A picture of the page, drawn by the browser itself from a copy of the page's own elements and styles. No permission is
// asked and nothing outside the page can be in it. What a page may not read shows as an empty box, such as another site's
// frame. Also runs inside a widget (`look-inside.ts`), so it imports nothing.

const SVG = "http://www.w3.org/2000/svg";

/**
 * The page as it shows in its window now, with `notShown` written on each box it can't look into. `inside` gives the
 * picture a frame's own page made of itself, as a data address, if it did. Fails when the page's styles can't be read
 * again, as with the server away.
 */
export async function pagePicture(
	notShown: string,
	inside: (frame: HTMLIFrameElement) => Promise<string | undefined> = async () => undefined,
): Promise<HTMLCanvasElement> {
	const page = document.documentElement;
	// The whole window, its own scroll bar included: a widget as wide as its frame.
	const { innerWidth: width, innerHeight: height } = window;
	const shown = document.scrollingElement ?? page;
	const redrawn = await drawnAnew(page);
	// The page moves on while its styles are read, so what it shows is copied first.
	const frames = new Map<HTMLIFrameElement, HTMLElement>();
	const copy = copyOf(page, { frames, redrawn });
	const sheets = [...document.styleSheets, ...document.adoptedStyleSheets].map((sheet) =>
		styleText(sheet, { width, height }),
	);
	const styles = (await Promise.all(sheets)).join("\n");
	await Promise.all([...copy.querySelectorAll("img")].map(holdPicture));
	await Promise.all(
		[...frames].map(async ([live, box]) => {
			const picture = await inside(live);
			if (picture !== undefined) box.replaceWith(standIn(live, picture));
		}),
	);

	// A document of its own: the page's rules against styles written into it don't reach there.
	const drawn = new Document();
	const svg = drawn.createElementNS(SVG, "svg");
	// What the styles look for on the page's root: the colour scheme, the language.
	for (const { name, value } of page.attributes) svg.setAttribute(name, value);
	svg.setAttribute("width", String(width));
	svg.setAttribute("height", String(height));
	const style = drawn.createElementNS(SVG, "style");
	style.textContent = `${styles}
		* , *::before, *::after { animation: none !important; transition: none !important; caret-color: transparent !important }
		[data-not-shown]::after { content: ${JSON.stringify(notShown)} }
		svg:root { font-size: ${getComputedStyle(page).fontSize} }`;
	const frame = drawn.createElementNS(SVG, "foreignObject");
	frame.setAttribute("width", "100%");
	frame.setAttribute("height", "100%");
	setStyle(copy, { display: "block", width: `${shown.clientWidth}px`, height: `${shown.clientHeight}px` });
	frame.append(copy);
	svg.append(style, frame);

	const picture = new Image();
	picture.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(withoutControls(new XMLSerializer().serializeToString(svg)))}`;
	await picture.decode();
	// A browser calls it ready before the pictures in its styles are in, which then come one by one.
	if (styles.includes("data:image")) await untilQuiet(smallLooks(picture, { width, height }), WAITS);
	const canvas = document.createElement("canvas");
	const scale = Math.min(devicePixelRatio, SHARPEST, MOST_PIXELS / Math.max(width, height));
	canvas.width = Math.round(width * scale);
	canvas.height = Math.round(height * scale);
	const pen = canvas.getContext("2d");
	if (pen === null) throw new Error("This browser gave no canvas to draw on.");
	pen.fillStyle = backdrop();
	pen.fillRect(0, 0, canvas.width, canvas.height);
	pen.drawImage(picture, 0, 0, canvas.width, canvas.height);
	return canvas;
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

/** Sharper, or longer, than this only makes the picture bigger: models scale it down. */
const SHARPEST = 2;
const MOST_PIXELS = 2400;

/**
 * What the canvases of `page` that read as empty show once they are drawn anew. A 3D program that doesn't keep its
 * drawing can be read only until the browser has shown it, and draws again when its canvas changes size. So each is made
 * a pixel lower, read right after the program has seen that, and given its size back.
 */
async function drawnAnew(page: HTMLElement): Promise<Map<HTMLCanvasElement, string>> {
	const empty = [...page.querySelectorAll("canvas")].filter((canvas) => canvas.clientHeight > 1 && isEmpty(canvas));
	return new Map(await Promise.all(empty.map(async (canvas) => [canvas, await drawingAtNewSize(canvas)] as const)));
}

function drawingAtNewSize(canvas: HTMLCanvasElement): Promise<string> {
	const before = drawingOf(canvas);
	const written = canvas.getAttribute("style");
	return new Promise((resolve) => {
		const read = (): void => {
			clearTimeout(unseen);
			// Made after the program's own observer, so called after it, with its drawing not yet shown and gone.
			const drawing = isEmpty(canvas) ? before : drawingOf(canvas);
			observer.disconnect();
			if (written === null) canvas.removeAttribute("style");
			else canvas.style.cssText = written;
			resolve(drawing);
		};
		const observer = new ResizeObserver(read);
		// A page in a tab nobody sees is told of no size.
		const unseen = setTimeout(read, UNSEEN_MS);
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

/** What only the live page knows and a copy doesn't: the empty box for each frame, and the canvases read anew. */
type Live = {
	readonly frames: Map<HTMLIFrameElement, HTMLElement>;
	readonly redrawn: ReadonlyMap<HTMLCanvasElement, string>;
};

/**
 * A copy of `page` with what only the live one has written into it: what is typed, drawn and scrolled to. Puts into
 * `frames` the empty box each frame has in it.
 */
function copyOf(page: HTMLElement, live: Live): HTMLElement {
	const copy = page.cloneNode(true) as HTMLElement;
	writeState(page, copy, live);
	for (const element of copy.querySelectorAll("script, link, style, noscript, template, [data-ending-style]"))
		element.remove();
	return copy;
}

function writeState(live: Element, copy: Element, known: Live): void {
	if (live instanceof HTMLCanvasElement) {
		copy.replaceWith(standIn(live, known.redrawn.get(live) ?? drawingOf(live)));
		return;
	}
	if (live instanceof HTMLIFrameElement || live instanceof HTMLVideoElement) {
		const box = standIn(live, "");
		if (live instanceof HTMLIFrameElement) known.frames.set(live, box);
		copy.replaceWith(box);
		return;
	}
	if (live instanceof HTMLElement && live.shadowRoot !== null) {
		copy.replaceWith(standIn(live, ""));
		return;
	}
	if (live instanceof HTMLInputElement) {
		copy.setAttribute("value", live.value);
		copy.toggleAttribute("checked", live.checked);
	}
	if (live instanceof HTMLOptionElement) copy.toggleAttribute("selected", live.selected);
	if (live instanceof HTMLTextAreaElement) copy.textContent = live.value;
	// A browser leaves out what is far from the window, and a copy it hasn't laid out yet is. It has guessed how high
	// that is, and what is in view stands where the guesses put it.
	if (
		copy instanceof HTMLElement &&
		live instanceof HTMLElement &&
		getComputedStyle(live).contentVisibility === "auto"
	)
		setStyle(copy, {
			"content-visibility": "visible",
			"box-sizing": "border-box",
			height: `${live.getBoundingClientRect().height}px`,
		});
	if (copy instanceof HTMLElement && live instanceof HTMLElement && getComputedStyle(live).position === "sticky") {
		const { x, y } = stuckBy(live);
		setStyle(copy, { position: "relative", inset: "auto", left: `${x}px`, top: `${y}px` });
	}
	if (live instanceof HTMLImageElement && copy instanceof HTMLImageElement && live.currentSrc.startsWith("blob:"))
		copy.src = drawingOf(drawn(live));
	// By place, before any of them is replaced.
	const copies = [...copy.children];
	const scroll = scrollOf(live);
	if (scroll !== undefined && copy instanceof HTMLElement) {
		setStyle(copy, { overflow: "clip", ...scroll.bar });
	}
	for (const [index, child] of [...live.children].entries()) {
		const childCopy = copies[index];
		if (childCopy === undefined) continue;
		if (scroll?.moved !== undefined && childCopy instanceof HTMLElement)
			setStyle(childCopy, { translate: scroll.moved });
		writeState(child, childCopy, known);
	}
}

/** How far `live`, which sticks, is held from where it would stand. It is let go for the measuring and put back at once. */
function stuckBy(live: HTMLElement): { readonly x: number; readonly y: number } {
	const held = live.getBoundingClientRect();
	const written = live.getAttribute("style");
	setStyle(live, { position: "relative", inset: "auto" });
	const free = live.getBoundingClientRect();
	if (written === null) live.removeAttribute("style");
	else live.style.cssText = written;
	return { x: held.left - free.left, y: held.top - free.top };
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
function scrollOf(live: Element): { readonly moved?: string; readonly bar: Record<string, string> } | undefined {
	const style = getComputedStyle(live);
	const isPage = live === document.documentElement;
	if (!(live instanceof HTMLElement)) return undefined;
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

/** A picture in the place of `live`, as large, with its styles; `source` `""`: a striped box that says it can't be shown. */
function standIn(live: HTMLElement, source: string): HTMLElement {
	const box = document.createElement(source === "" ? "div" : "img");
	for (const { name, value } of live.attributes)
		if (!["src", "srcdoc", "style"].includes(name)) box.setAttribute(name, value);
	box.style.cssText = live.style.cssText;
	setStyle(box, {
		"box-sizing": "border-box",
		width: `${live.offsetWidth}px`,
		height: `${live.offsetHeight}px`,
	});
	if (source !== "") {
		box.setAttribute("src", source);
		return box;
	}
	box.dataset.notShown = "";
	setStyle(box, {
		display: "grid",
		"place-content": "center",
		background: "repeating-linear-gradient(45deg, #8883 0 8px, #8881 8px 16px)",
		color: "#999",
		font: "16px sans-serif",
	});
	return box;
}

function drawingOf(canvas: HTMLCanvasElement): string {
	try {
		return canvas.width === 0 || canvas.height === 0 ? "" : canvas.toDataURL();
	} catch {
		// It shows another site's picture, which a page may show but not read.
		return "";
	}
}

/** Puts the picture `image` shows into the copy itself: a drawing loads nothing from outside. */
async function holdPicture(image: HTMLImageElement): Promise<void> {
	const source = image.getAttribute("src");
	image.removeAttribute("srcset");
	image.removeAttribute("loading");
	if (source === null || source.startsWith("data:")) return;
	image.setAttribute("src", (await dataAddress(new URL(source, document.baseURI).href)) ?? "");
}

/**
 * The rules of `sheet` as they were written: a browser's own account of them loses values that came from a variable.
 * Conditions on the window or the device are settled as they are now, as a picture has neither.
 */
async function styleText(
	sheet: CSSStyleSheet,
	shownIn: { readonly width: number; readonly height: number },
): Promise<string> {
	const written = await writtenIn(sheet);
	const settled = written.replace(/@media\s*([^{]+)\{/g, (_rule, condition: string) =>
		matchMedia(condition.trim()).matches ? "@media all {" : "@media not all {",
	);
	const fonts = inPixels(settled, shownIn).replace(/@font-face\s*\{[^}]*\}/g, (face) => (isInUse(face) ? face : ""));
	const outside = new Set(
		[...fonts.matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/g)].flatMap(([, address]) => address ?? []),
	);
	const held = await Promise.all(
		[...outside]
			.filter((address) => !/^(data:|#)/.test(address))
			.map(
				async (address) =>
					[address, await dataAddress(new URL(address, sheet.href ?? document.baseURI).href)] as const,
			),
	);
	return held.reduce((text, [address, data]) => text.replaceAll(address, data ?? "data:,"), fonts);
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
