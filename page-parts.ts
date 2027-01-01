// What the page shows where, in words: every part of it that has a name people see, or one Roam's own markup gives it.
// Also runs inside a widget (`look-inside.ts`), so it imports types alone.

import type { Area, Part } from "./part.ts";

/**
 * The named parts of `document` that can be seen in its window, each after the one around it, and the place in that list
 * of each frame with a page of its own.
 */
export function namedParts(document: Document): {
	readonly parts: Part[];
	readonly frames: ReadonlyMap<HTMLIFrameElement, number>;
} {
	// What scrolls the window, and so is as large as what shows of it: the body, on a page without a doctype.
	const view = document.scrollingElement ?? document.documentElement;
	const parts: Part[] = [];
	const frames = new Map<HTMLIFrameElement, number>();
	const visit = (element: Element, seen: Area, within: number | null): void => {
		const style = getComputedStyle(element);
		// Drawn by its content alone, an element counts as not visible, yet its content is.
		if (style.display !== "contents" && !element.checkVisibility({ visibilityProperty: true })) return;
		const box = element.getBoundingClientRect();
		const area = overlap(seen, box);
		let around = within;
		if (area.width >= 1 && area.height >= 1) {
			const name = nameOf(element, style.display);
			const mark = markOf(element);
			if (name !== "" || mark !== "") around = parts.push({ name, mark, area: rounded(area), within }) - 1;
			if (element instanceof HTMLIFrameElement && around !== null && around !== within) frames.set(element, around);
		}
		// What lies outside a part that cuts off its content can't be seen.
		const inside = style.display !== "contents" && style.overflow !== "visible" ? area : seen;
		if (inside.width <= 0 || inside.height <= 0) return;
		for (const child of element.children) visit(child, inside, around);
	};
	visit(document.body, { left: 0, top: 0, width: view.clientWidth, height: view.clientHeight }, null);
	return { parts, frames };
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

function rounded({ left, top, width, height }: Area): Area {
	return { left: Math.round(left), top: Math.round(top), width: Math.round(width), height: Math.round(height) };
}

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
	// As they are seen: with a space where a new line starts.
	const seen = element instanceof HTMLElement ? element.innerText : (element.textContent ?? "");
	const label = own === "" && !HOLDERS.has(kind) ? seen : own;
	const words = [...label.replace(/\s+/g, " ").replaceAll('"', "'").trim()];
	if (words.length === 0) return "";
	return `${kind} "${words.length > 60 ? `${words.slice(0, 59).join("")}…` : words.join("")}"`;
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
