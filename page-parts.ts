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
			const name = nameOf(element);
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

/** What people call an element, by its role. Only these get a name. */
const KINDS: Readonly<Record<string, string>> = {
	a: "link",
	article: "message",
	aside: "sidebar",
	button: "button",
	canvas: "picture",
	combobox: "choice",
	dialog: "dialog",
	h1: "heading",
	h2: "heading",
	h3: "heading",
	h4: "heading",
	header: "header",
	iframe: "widget",
	img: "picture",
	input: "field",
	li: "line",
	link: "link",
	main: "main area",
	menu: "menu",
	menuitem: "menu item",
	meter: "meter",
	nav: "navigation",
	p: "text",
	pre: "text",
	section: "section",
	separator: "divider",
	tab: "tab",
	tablist: "tabs",
	td: "text",
	textarea: "field",
	textbox: "field",
};

/** The kinds named by the words in them when they have no label of their own. */
const SAY_THEIR_NAME = new Set(["button", "choice", "heading", "line", "link", "menu item", "tab", "text"]);

/** Whether `part` is something people press or fill in: a click on what is in it means all of it. */
export function isControl({ name }: Part): boolean {
	return /^(button|choice|field|link|menu item|tab) "/.test(name);
}

/** Whether `part` only holds other things: a click in the free room of a large one means that spot. */
export function isContainer({ name }: Part): boolean {
	return name === "" || /^(dialog|header|main area|menu|navigation|section|sidebar|tabs|widget) "/.test(name);
}

function nameOf(element: Element): string {
	const kind = KINDS[element.getAttribute("role") ?? ""] ?? KINDS[element.localName];
	if (kind === undefined) return "";
	const own = element.getAttribute("aria-label") ?? element.getAttribute("title") ?? element.getAttribute("alt") ?? "";
	const label = own === "" && SAY_THEIR_NAME.has(kind) ? (element.textContent ?? "") : own;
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
