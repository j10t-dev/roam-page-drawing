// A picture of the page, drawn by the browser itself from a copy of the page's own elements and styles. No permission is
// asked and nothing outside the page can be in it. What a page may not read shows as an empty box: another site's frame,
// an HTML widget among them, and a 3D drawing its program doesn't keep.

const SVG = "http://www.w3.org/2000/svg";

/**
 * The page as it shows in its window now, with `notShown` written on each box it can't look into. Fails when its styles
 * can't be read again, as with the server away.
 */
export async function pagePicture(notShown: string): Promise<HTMLCanvasElement> {
	const page = document.documentElement;
	const width = page.clientWidth;
	const height = page.clientHeight;
	// The page moves on while its styles are read, so what it shows is copied first.
	const copy = copyOf(page);
	const sheets = [...document.styleSheets, ...document.adoptedStyleSheets].map((sheet) =>
		styleText(sheet, { width, height }),
	);
	const styles = (await Promise.all(sheets)).join("\n");
	await Promise.all([...copy.querySelectorAll("img")].map(holdPicture));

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
	setStyle(copy, { display: "block", width: `${width}px`, height: `${height}px` });
	frame.append(copy);
	svg.append(style, frame);

	const picture = new Image();
	picture.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(withoutControls(new XMLSerializer().serializeToString(svg)))}`;
	await picture.decode();
	const canvas = document.createElement("canvas");
	const scale = Math.min(devicePixelRatio, SHARPEST, MOST_PIXELS / Math.max(width, height));
	canvas.width = Math.round(width * scale);
	canvas.height = Math.round(height * scale);
	const pen = canvas.getContext("2d");
	if (pen === null) throw new Error("This browser gave no canvas to draw on.");
	pen.fillStyle = getComputedStyle(document.body).backgroundColor;
	pen.fillRect(0, 0, canvas.width, canvas.height);
	pen.drawImage(picture, 0, 0, canvas.width, canvas.height);
	return canvas;
}

/** Sharper, or longer, than this only makes the picture bigger: models scale it down. */
const SHARPEST = 2;
const MOST_PIXELS = 2400;

/** A copy of `page` with what only the live one has written into it: what is typed, drawn and scrolled to. */
function copyOf(page: HTMLElement): HTMLElement {
	const copy = page.cloneNode(true) as HTMLElement;
	writeState(page, copy);
	for (const element of copy.querySelectorAll("script, link, style, noscript, template, [data-ending-style]"))
		element.remove();
	return copy;
}

function writeState(live: Element, copy: Element): void {
	if (live instanceof HTMLCanvasElement) {
		copy.replaceWith(standIn(live, drawingOf(live)));
		return;
	}
	if (live instanceof HTMLIFrameElement || live instanceof HTMLVideoElement) {
		copy.replaceWith(standIn(live, ""));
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
	// By place, before any of them is replaced.
	const copies = [...copy.children];
	const scroll = live === document.documentElement ? undefined : scrollOf(live);
	if (scroll !== undefined && copy instanceof HTMLElement) {
		setStyle(copy, { overflow: "clip", ...scroll.bar });
	}
	for (const [index, child] of [...live.children].entries()) {
		const childCopy = copies[index];
		if (childCopy === undefined) continue;
		if (scroll?.moved !== undefined && childCopy instanceof HTMLElement)
			setStyle(childCopy, { translate: scroll.moved });
		writeState(child, childCopy);
	}
}

/** How far `live` is scrolled, as a move of its content, and the room its scroll bar takes. Nothing if it can't scroll. */
function scrollOf(live: Element): { readonly moved?: string; readonly bar: Record<string, string> } | undefined {
	const style = getComputedStyle(live);
	if (!/auto|scroll|hidden/.test(`${style.overflowX} ${style.overflowY}`) || !(live instanceof HTMLElement))
		return undefined;
	const { scrollLeft, scrollTop } = live;
	const borders = Number.parseFloat(style.borderLeftWidth) + Number.parseFloat(style.borderRightWidth);
	const bar = live.offsetWidth - live.clientWidth - borders;
	return {
		...(scrollLeft === 0 && scrollTop === 0 ? {} : { moved: `${-scrollLeft}px ${-scrollTop}px` }),
		bar: bar >= 1 ? { "padding-right": `${Number.parseFloat(style.paddingRight) + bar}px` } : {},
	};
}

/** A picture in the place of `live`, as large, with its styles; `source` `""`: a striped box that says it can't be shown. */
function standIn(live: HTMLElement, source: string): HTMLElement {
	const box = document.createElement(source === "" ? "div" : "img");
	for (const { name, value } of live.attributes)
		if (!["src", "srcdoc", "style"].includes(name)) box.setAttribute(name, value);
	box.style.cssText = live.style.cssText;
	setStyle(box, { width: `${live.offsetWidth}px`, height: `${live.offsetHeight}px` });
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
	const written =
		sheet.href === null
			? [...sheet.cssRules].map(({ cssText }) => cssText).join("\n")
			: await (await readAgain(sheet.href)).text();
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

/** What is at `address`, as a data address; nothing if it can't be read. */
async function dataAddress(address: string): Promise<string | undefined> {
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
