// What the page shows where, in words: every part of it that has a name people see, or one Roam's own markup gives it.
// Also runs inside a widget (`look-inside.ts`), so it imports types alone.

import type { Area, Part } from "./part.ts";

/**
 * The named parts of `document` that can be seen in its window, each after the one around it, and the place in that list
 * of each frame with a page of its own. For each canvas, where something has opened over
 * the page after it: a dialog, a menu, a list of choices or a sidebar.
 */
export function namedParts(document: Document): {
	readonly parts: Part[];
	readonly frames: ReadonlyMap<HTMLIFrameElement, number>;
	readonly canvases: ReadonlyMap<HTMLCanvasElement, readonly Area[]>;
} {
	// What scrolls the window, and so is as large as what shows of it: the body, on a page without a doctype.
	const view = document.scrollingElement ?? document.documentElement;
	const parts: Part[] = [];
	const frames = new Map<HTMLIFrameElement, number>();
	const canvases = new Map<HTMLCanvasElement, Area[]>();
	const visit = (element: Element, seen: Area, within: number | null): void => {
		const style = getComputedStyle(element);
		// Drawn by its content alone, an element counts as not visible, yet its content is.
		// Nor is anything in a row of a long chat that the browser leaves out as far from the window.
		if (
			style.display !== "contents" &&
			!element.checkVisibility({ visibilityProperty: true, contentVisibilityAuto: true })
		)
			return;
		const box = element.getBoundingClientRect();
		const area = overlap(seen, box);
		let around = within;
		if (area.width >= 1 && area.height >= 1) {
			const name = nameOf(element, style.display);
			const mark = markOf(element);
			if (name !== "" || mark !== "") around = parts.push({ name, mark, area: rounded(area), within }) - 1;
			if (element instanceof HTMLIFrameElement && around !== null && around !== within) frames.set(element, around);
			if (element instanceof HTMLCanvasElement) canvases.set(element, []);
			else if (element.matches(OPENS_OVER)) for (const over of canvases.values()) over.push(area);
		}
		// What lies outside a part that cuts off its content can't be seen.
		const inside = style.display !== "contents" && style.overflow !== "visible" ? area : seen;
		if (inside.width <= 0 || inside.height <= 0) return;
		for (const child of element.children) visit(child, inside, around);
	};
	visit(document.body, { left: 0, top: 0, width: view.clientWidth, height: view.clientHeight }, null);
	return { parts, frames, canvases };
}

/**
 * `parts` with what is inside the frame at place `frame`: the named parts of its own page, whose top left corner is at
 * `corner` here. The frame itself is called `name` and marked `mark` from then on.
 */
export function withInside(
	parts: readonly Part[],
	{
		frame,
		corner,
		name,
		mark,
		inside,
	}: {
		readonly frame: number;
		readonly corner: { readonly left: number; readonly top: number };
		readonly name: string;
		readonly mark: string;
		readonly inside: readonly Part[];
	},
): Part[] {
	const outer = parts[frame];
	if (outer === undefined) return [...parts];
	const within: Part[] = [];
	const places = new Map<number, number>();
	for (const [index, part] of inside.entries()) {
		const { left, top, width, height } = part.area;
		const area = overlap(outer.area, { left: left + corner.left, top: top + corner.top, width, height });
		if (area.width < 1 || area.height < 1) continue;
		const around = part.within === null ? undefined : places.get(part.within);
		places.set(index, frame + within.push({ ...part, area: rounded(area), within: around ?? frame }));
	}
	// Right after the frame: what comes later on the page may lie in front of it.
	const later = parts
		.slice(frame + 1)
		.map((part) =>
			part.within !== null && part.within > frame ? { ...part, within: part.within + within.length } : part,
		);
	return [...parts.slice(0, frame), { ...outer, name, mark }, ...within, ...later];
}

/** The part of `one` that `other` covers; without width or height where they don't meet. */
export function overlap(one: Area, other: Area): Area {
	const left = Math.max(one.left, other.left);
	const top = Math.max(one.top, other.top);
	return {
		left,
		top,
		width: Math.max(0, Math.min(one.left + one.width, other.left + other.width) - left),
		height: Math.max(0, Math.min(one.top + one.height, other.top + other.height) - top),
	};
}

/** Whether all of `inner` lies in `outer`. */
export function holds(outer: Area, inner: Area): boolean {
	return (
		outer.left <= inner.left &&
		outer.top <= inner.top &&
		outer.left + outer.width >= inner.left + inner.width &&
		outer.top + outer.height >= inner.top + inner.height
	);
}

function rounded({ left, top, width, height }: Area): Area {
	return { left: Math.round(left), top: Math.round(top), width: Math.round(width), height: Math.round(height) };
}

/** What opens over what was there. Many a dialog has no name here: Roam's are named by their heading. */
const OPENS_OVER = 'dialog, aside, [role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"]';

/** What people call an element, by its role. */
const KINDS: Readonly<Record<string, string>> = {
	a: "link",
	article: "message",
	aside: "sidebar",
	blockquote: "text",
	button: "button",
	canvas: "picture",
	checkbox: "tick box",
	combobox: "choice",
	dd: "text",
	dialog: "dialog",
	dt: "text",
	group: "group",
	h1: "heading",
	h2: "heading",
	h3: "heading",
	h4: "heading",
	h5: "heading",
	h6: "heading",
	header: "header",
	iframe: "widget",
	img: "picture",
	input: "field",
	label: "label",
	li: "line",
	link: "link",
	listitem: "line",
	main: "main area",
	menu: "menu",
	menuitem: "menu item",
	meter: "meter",
	nav: "navigation",
	option: "choice",
	p: "text",
	pre: "text",
	radio: "choice",
	radiogroup: "group",
	row: "row",
	section: "section",
	select: "field",
	separator: "divider",
	summary: "button",
	switch: "tick box",
	tab: "tab",
	tablist: "tabs",
	textarea: "field",
	textbox: "field",
	tr: "row",
	treeitem: "row",
};

/** The kinds that other things stand in, named only by a label of their own: their words are those of all in them. */
const HOLDERS = new Set([
	"dialog",
	"divider",
	"field",
	"group",
	"header",
	"main area",
	"menu",
	"message",
	"meter",
	"navigation",
	"picture",
	"section",
	"sidebar",
	"tabs",
	"widget",
]);

/** What is ticked or chosen, and the line with its words that belongs to it. */
const TICKS = '[role="checkbox"], [role="switch"], [type="checkbox"]';
const CHOICES = '[role="radio"], [type="radio"]';

/** Whether `part` is something people press or fill in: a click on what is in it means all of it. */
export function isControl({ name }: Part): boolean {
	return /^(button|choice|field|label|link|menu item|tab|tick box) "/.test(name);
}

/** Whether `part` is one line of several: a click on words in it means the line. */
export function isLine({ name }: Part): boolean {
	return /^(line|row) "/.test(name);
}

/** Whether `part` only holds other things: a click in the free room of a large one means that spot. */
export function isContainer({ name }: Part): boolean {
	return (
		name === "" ||
		/^(dialog|group|header|line|main area|menu|navigation|row|section|sidebar|tabs|widget) "/.test(name)
	);
}

function kindOf(element: Element, display: string): string | undefined {
	if (element.localName === "label") {
		if (element.querySelector(CHOICES) !== null) return "choice";
		return element.querySelector(TICKS) === null ? "label" : "tick box";
	}
	// The line is what people see as the choice or the step, not the mark in it.
	if (element.matches(`${CHOICES}, ${TICKS}`) && element.closest("label") !== null) return undefined;
	const known = KINDS[element.getAttribute("role") ?? ""] ?? KINDS[element.localName];
	if (known !== undefined) return known;
	// A plain box: one of several alike is a row, and one with words of its own a text.
	if (display.startsWith("inline")) return undefined;
	const isAlike = (other: Element | null): boolean =>
		other !== null && other.localName === element.localName && other.className === element.className;
	if (
		element.childElementCount > 1 &&
		element.classList.length > 0 &&
		(isAlike(element.previousElementSibling) || isAlike(element.nextElementSibling))
	)
		return "row";
	return [...element.childNodes].some((node) => node instanceof Text && node.data.trim() !== "") ? "text" : undefined;
}

function nameOf(element: Element, display: string): string {
	const kind = kindOf(element, display);
	if (kind === undefined) return "";
	const own =
		element.getAttribute("aria-label") ??
		element.getAttribute("title") ??
		element.getAttribute("alt") ??
		element.getAttribute("placeholder") ??
		"";
	const label = own === "" && !HOLDERS.has(kind) ? firstWords(element) : own;
	const words = [...label.replace(/\s+/g, " ").replaceAll('"', "'").trim()];
	if (words.length === 0) return "";
	return `${kind} "${words.length > 60 ? `${words.slice(0, 59).join("")}…` : words.join("")}"`;
}

/** What has words of its own that nobody sees there. */
const UNREAD = new Set(["canvas", "desc", "iframe", "metadata", "textarea", "title", "video"]);
/** More than a name takes, whatever white space is in it. */
const ENOUGH = 200;

/**
 * The words in `element` as they are seen, with a space where a new line starts: `innerText`, which reads all of a long
 * message each time, up to what a name needs.
 */
function firstWords(element: Element): string {
	let words = "";
	const space = (): void => {
		if (!words.endsWith(" ")) words += " ";
	};
	const read = (node: Node, style: CSSStyleDeclaration): void => {
		if (node instanceof Text) {
			if (style.visibility === "visible") words += inCase(node.data.replace(/\s+/g, " "), style.textTransform);
			return;
		}
		if (!(node instanceof Element) || UNREAD.has(node.localName)) return;
		const own = node === element ? style : getComputedStyle(node);
		const isContents = own.display === "contents";
		if (!isContents && !node.checkVisibility()) return;
		const isApart = !(isContents || own.display.startsWith("inline")) || node.localName === "br";
		if (isApart) space();
		const isFolded = node instanceof HTMLDetailsElement && !node.open;
		for (const child of isFolded ? node.querySelectorAll(":scope > summary") : node.childNodes) {
			if (words.length > ENOUGH) return;
			read(child, own);
		}
		if (isApart) space();
	};
	read(element, getComputedStyle(element));
	return words;
}

function inCase(text: string, transform: string): string {
	switch (transform) {
		case "uppercase":
			return text.toUpperCase();
		case "lowercase":
			return text.toLowerCase();
		case "capitalize":
			return text.replace(/(?<![\p{L}\p{N}'’])\p{L}/gu, (letter) => letter.toUpperCase());
		default:
			return text;
	}
}

/** The attributes of Roam's component library, which say nothing about which part it is. */
const LIBRARY = /^data-(base-ui|composite|activation)-/;
/** A value that says which one it is without being an id. */
const PLAIN_VALUE = /^[a-z][a-z0-9.-]{0,39}$/i;

/** The first attribute by which Roam's own markup names `element`: two words or more, as in `data-pane-group`. */
function markOf(element: Element): string {
	const attribute = [...element.attributes].find(
		({ name }) => /^data-[a-z]+-[a-z-]+$/.test(name) && !LIBRARY.test(name),
	);
	if (attribute === undefined) return "";
	return PLAIN_VALUE.test(attribute.value) ? `${attribute.name}="${attribute.value}"` : attribute.name;
}
