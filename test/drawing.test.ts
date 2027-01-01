// What an agent reads about a drawing. The page is a small one: a sidebar with a list, free room and a foot with two
// buttons, and a chat beside it.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
	clickedThing,
	type Drawing,
	drawingMessage,
	listedNotes,
	type Mark,
	sentArea,
	shortPlace,
} from "../drawing.ts";
import { withInside } from "../page-parts.ts";
import type { Part } from "../part.ts";

const part = (
	name: string,
	mark: string,
	[left, top, width, height]: readonly [number, number, number, number],
	within: number | null,
): Part => ({
	name,
	mark,
	area: { left, top, width, height },
	within,
});

const PAGE = {
	address: "/w/pi/work",
	width: 1000,
	height: 800,
	parts: [
		part('sidebar "Projects"', "data-coding-sidebar", [0, 0, 300, 800], null),
		part("", "data-coding-places", [0, 200, 300, 550], 0),
		part('button "Settled"', "", [10, 300, 280, 30], 1),
		part("", "data-coding-rail-foot", [0, 750, 300, 50], 0),
		part('link "Home"', "data-coding-pi-mark", [10, 760, 30, 30], 3),
		part('button "Settings"', "", [260, 760, 30, 30], 3),
		part('main area "Chat"', "", [300, 0, 700, 800], null),
		part('heading "Secret plan"', "", [320, 20, 300, 30], 6),
	],
};
const drawn = (marks: readonly Mark[], rest: Partial<Drawing> = {}): Pick<Drawing, "marks" | "shows" | "sentence"> => ({
	marks: [...marks],
	shows: "page",
	sentence: "",
	...rest,
});
const ABOVE_THE_FOOT: Mark = { kind: "box", from: { x: 290, y: 745 }, to: { x: 10, y: 720 }, text: "" };

describe("what an agent reads about a drawing", () => {
	it("GIVEN a box on free room WHEN it is sent THEN the message has the page, what is around it and what is next to it", () => {
		assert.equal(
			drawingMessage(drawn([ABOVE_THE_FOOT]), PAGE),
			[
				"The picture is a page of Pi Roam with my drawing on it. The page was 1000 × 800 px, at `/w/pi/work`.",
				"My marks, by the number beside each. Places are in the page's pixels, from its top left corner. A `data-…` name is an attribute in the markup of Roam or one of its plugins: search their source for it to find the component. What stands so after a widget's name is its id.",
				'1. A box, X 10 to 290, Y 720 to 745.\n   Inside: `data-coding-places`, in sidebar "Projects" (`data-coding-sidebar`).\n   Nearest: above link "Home" (`data-coding-pi-mark`).',
			].join("\n\n"),
		);
	});

	it("GIVEN a box around the foot WHEN it is sent THEN what it covers is named, by the outermost parts", () => {
		const message = drawingMessage(
			drawn([{ kind: "box", from: { x: 0, y: 748 }, to: { x: 300, y: 800 }, text: "" }]),
			PAGE,
		);
		assert.match(message, /Under it: link "Home" \(`data-coding-pi-mark`\), button "Settings"\.$/);
	});

	it("GIVEN an arrow WHEN it is sent THEN the place is that of its tip", () => {
		const message = drawingMessage(
			drawn([{ kind: "arrow", from: { x: 600, y: 400 }, to: { x: 25, y: 775 }, text: "" }]),
			PAGE,
		);
		assert.match(
			message,
			/1\. An arrow from X 600, Y 400 to X 25, Y 775\. .*\n {3}Inside: link "Home" \(`data-coding-pi-mark`\), in `data-coding-rail-foot`, in sidebar "Projects"/,
		);
	});

	it("GIVEN a note on a box WHEN it is sent THEN it stands first, with the box it is on", () => {
		const message = drawingMessage(drawn([{ ...ABOVE_THE_FOOT, text: " Bar here " }]), PAGE);
		assert.match(message, /\n1\. Bar here\n {3}A box, X 10 to 290, Y 720 to 745\.\n {3}Inside: /);
	});

	it("GIVEN a part of the page chosen WHEN it is sent THEN every mark is told, and what is not all in the picture is not named", () => {
		const message = drawingMessage(
			drawn([ABOVE_THE_FOOT], { shows: { left: 0, top: 600, width: 290, height: 200 } }),
			{ ...PAGE, address: "/w/pi/work/-/~side/home/me/secret.txt" },
		);
		assert.match(message, /at `\/w\/pi\/work`\. The picture shows X 0 to 302, Y 600 to 800 of it\./);
		assert.match(message, /\n1\. A box.*\n {3}Inside: .*sidebar "Projects"/);
		assert.match(message, /Nearest: above link "Home"/);
		assert.doesNotMatch(message, /secret|Secret plan|Chat|Settled/);
	});

	it("GIVEN a spot beside a part, in no column with it WHEN it is sent THEN that part still says where it is", () => {
		const message = drawingMessage(drawn([{ kind: "words", at: { x: 60, y: 740 }, text: "bar" }]), PAGE);
		assert.match(message, /Nearest: above and right of link "Home" \(`data-coding-pi-mark`\)/);
	});

	it("GIVEN marks with and without a note WHEN they are listed in the message THEN each has its number and its note, or what it is on", () => {
		assert.deepEqual(listedNotes([{ ...ABOVE_THE_FOOT, text: " Bar here " }, ABOVE_THE_FOOT], PAGE.parts), [
			{ number: 1, words: "Bar here" },
			{ number: 2, words: 'sidebar "Projects", above link "Home"' },
		]);
	});

	it("GIVEN a mark WHEN it is listed for the person THEN its place is the named part around it and the nearest one", () => {
		assert.equal(shortPlace(ABOVE_THE_FOOT, PAGE.parts), 'sidebar "Projects", above link "Home"');
	});
});

describe("the part of a page that is sent", () => {
	const FAR: Mark = { kind: "box", from: { x: 600, y: 400 }, to: { x: 700, y: 450 }, text: "" };

	it("GIVEN marks WHEN nothing was chosen THEN it is the page around all of them, with room, and never beyond the page", () => {
		assert.deepEqual(sentArea(drawn([ABOVE_THE_FOOT], { shows: "marks" }), PAGE), {
			left: 0,
			top: 560,
			width: 450,
			height: 240,
		});
		assert.deepEqual(sentArea(drawn([ABOVE_THE_FOOT, FAR], { shows: "marks" }), PAGE), {
			left: 0,
			top: 240,
			width: 860,
			height: 560,
		});
	});

	it("GIVEN no mark yet WHEN nothing was chosen THEN it is the whole page", () => {
		assert.deepEqual(sentArea(drawn([], { shows: "marks" }), PAGE), { left: 0, top: 0, width: 1000, height: 800 });
	});

	it("GIVEN a part chosen with a mark outside it WHEN it is sent THEN it grows to have that mark in it", () => {
		const shows = { left: 100, top: 100, width: 50, height: 50 };
		assert.deepEqual(sentArea(drawn([FAR], { shows }), PAGE), { left: 100, top: 100, width: 612, height: 362 });
	});
});

describe("the thing a click means", () => {
	it("GIVEN a click on an icon in a button WHEN it is read THEN it is the whole button", () => {
		const parts = [...PAGE.parts, part("", "data-icon-mark", [265, 765, 20, 20], 5)];
		assert.deepEqual(clickedThing({ x: 270, y: 770 }, parts), {
			kind: "thing",
			at: { x: 270, y: 770 },
			area: { left: 260, top: 760, width: 30, height: 30 },
			name: 'button "Settings"',
			text: "",
		});
	});

	it("GIVEN a click on free room WHEN it is sent THEN the agent reads the spot, what it is part of and what is next to it", () => {
		const mark = clickedThing({ x: 100, y: 735 }, PAGE.parts);
		assert.ok(mark);
		const message = drawingMessage(drawn([{ ...mark, text: "Bar here" }]), PAGE);
		assert.match(
			message,
			/\n1\. Bar here\n {3}I clicked part of sidebar "Projects", at X 100, Y 735\.\n {3}Inside: `data-coding-places`, in sidebar "Projects".*\n {3}Nearest: above and right of link "Home"/,
		);
	});

	it("GIVEN a click beside every thing WHEN it is read THEN it means none", () => {
		assert.equal(clickedThing({ x: 5000, y: 5000 }, PAGE.parts), undefined);
	});
});

describe("what is inside a frame", () => {
	it("GIVEN a widget's own parts, one scrolled out of it WHEN they are put in THEN they stand where the page shows them, and the other is left out", () => {
		const page = [
			part('sidebar "Projects"', "", [0, 0, 300, 800], null),
			part('widget "The widget"', "data-x-frame", [400, 100, 200, 300], null),
			part('menu "More"', "", [500, 110, 90, 60], null),
			part('menu item "Delete"', "", [500, 120, 90, 30], 2),
		];
		const inside = [
			part('line "Dig"', "", [10, 20, 180, 30], null),
			part('button "Done"', "", [150, 25, 40, 20], 0),
			part('line "Sow"', "", [10, 320, 180, 30], null),
			part('button "Done"', "", [150, 325, 40, 20], 2),
		];
		assert.deepEqual(
			withInside(page, { frame: 1, corner: { left: 400, top: 100 }, name: 'widget "Tracker"', mark: "w1", inside }),
			[
				page[0],
				part('widget "Tracker"', "w1", [400, 100, 200, 300], null),
				part('line "Dig"', "", [410, 120, 180, 30], 1),
				part('button "Done"', "", [550, 125, 40, 20], 2),
				// In front of the widget, so still after all that is in it.
				part('menu "More"', "", [500, 110, 90, 60], null),
				part('menu item "Delete"', "", [500, 120, 90, 30], 4),
			],
		);
	});
});
