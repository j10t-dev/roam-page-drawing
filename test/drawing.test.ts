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
	marksAmong,
	sentArea,
	shortPlace,
	widerThing,
} from "../drawing.ts";
import { withInside } from "../page-parts.ts";
import type { Area, Part } from "../part.ts";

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

	it("GIVEN marks on a drawing that says what it shows WHEN they are sent THEN each says what is drawn under it, and one on nothing says no more", () => {
		// Two things drawn beside each other, left and right of X 600.
		const drawnAt = ({ left, top, width }: Area): string[] =>
			top > 400 ? [] : [...(left < 600 ? ['"Lid"'] : []), ...(left + width > 600 ? ['"Hopper"'] : [])];
		const message = drawingMessage(
			drawn([
				{ kind: "arrow", from: { x: 900, y: 700 }, to: { x: 500, y: 300 }, text: "" },
				{ kind: "box", from: { x: 500, y: 200 }, to: { x: 700, y: 300 }, text: "" },
				{ kind: "words", at: { x: 500, y: 500 }, text: "why" },
				{
					kind: "line",
					points: [
						{ x: 400, y: 200 },
						{ x: 500, y: 300 },
					],
					text: "",
				},
			]),
			PAGE,
			{ drawnAt },
		);
		const [arrow = "", box = "", words = "", line = ""] = message.split("\n\n").slice(2);
		assert.match(arrow, /its tip\.\n {3}Drawn there: "Lid"\.\n {3}Inside: /);
		assert.match(box, /\n {3}Drawn there, the most covered first: "Lid"; "Hopper"\.\n {3}Inside: /);
		assert.doesNotMatch(words, /Drawn/);
		assert.match(line, /\n {3}Drawn in the box around the line: "Lid"\.\n/);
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

	it("GIVEN a link that is most of its line WHEN it is clicked THEN the line is taken, but a button or a field in one stays itself", () => {
		const parts = [
			part('navigation "Sessions"', "", [0, 0, 300, 800], null),
			part('line "Plan 5m"', "", [10, 40, 280, 32], 0),
			part('link "Plan"', "", [20, 46, 200, 20], 1),
			part('button "More"', "", [260, 46, 20, 20], 1),
			part('row "Name"', "", [10, 100, 280, 40], 0),
			part('field "Name"', "", [20, 105, 240, 30], 4),
			part('row "Left"', "", [0, 200, 150, 500], 0),
		];
		assert.equal(clickedThing({ x: 30, y: 110 }, parts)?.name, 'field "Name"');
		assert.deepEqual(clickedThing({ x: 30, y: 600 }, parts)?.area.width, 0, "free room in a tall one is the spot");
		assert.equal(clickedThing({ x: 30, y: 50 }, parts)?.name, 'line "Plan 5m"');
		assert.equal(clickedThing({ x: 265, y: 50 }, parts)?.name, 'button "More"');
	});

	it("GIVEN a choice in boxes hardly larger than each other WHEN its spot is clicked on and on THEN only what is clearly larger comes, by the name people see, then the choice again", () => {
		const parts = [
			part("", "data-page", [0, 0, 2000, 1200], null),
			part('section "Chat"', "", [300, 0, 1700, 700], 0),
			part("", "data-scroller", [300, 0, 1690, 700], 1),
			part("", "data-row", [600, 100, 820, 500], 2),
			part("", "data-card", [610, 105, 760, 480], 3),
			part('group "Your answer"', "", [620, 300, 730, 250], 4),
			part('choice "By the fence"', "", [620, 370, 730, 70], 5),
		];
		const names: string[] = [];
		let thing = clickedThing({ x: 700, y: 400 }, parts);
		for (let click = 0; thing !== undefined && click < 6; click++) {
			names.push(thing.name);
			thing = widerThing(thing, parts);
		}
		assert.deepEqual(names, [
			'choice "By the fence"',
			'group "Your answer"',
			'part of section "Chat"',
			'section "Chat"',
			"part of the page",
			'choice "By the fence"',
		]);
	});

	it("GIVEN words in a box of their own WHEN they are clicked THEN the agent still reads what is next to them", () => {
		const page = { ...PAGE, parts: [...PAGE.parts, part('text "Waiting"', "", [320, 70, 200, 20], 6)] };
		const mark = clickedThing({ x: 330, y: 80 }, page.parts);
		assert.ok(mark);
		assert.match(drawingMessage(drawn([mark]), page), /Nearest: below heading "Secret plan"/);
	});

	it("GIVEN a click beside every thing WHEN it is read THEN it means none", () => {
		assert.equal(clickedThing({ x: 5000, y: 5000 }, PAGE.parts), undefined);
	});
});

describe("what is inside a frame", () => {
	it("GIVEN clicks on a widget before it told its parts WHEN it has THEN each means the thing in it, with its note, and one that took more stays", () => {
		const before = [
			part('main area "Chat"', "", [0, 0, 500, 500], null),
			part('widget "Tracker"', "", [100, 100, 300, 300], 0),
		];
		const inside = [part('button "Add"', "", [10, 10, 80, 30], null)];
		const after = withInside(before, {
			frame: 1,
			corner: { left: 100, top: 100 },
			name: 'widget "Tracker"',
			mark: "w1",
			inside,
		});
		const clicked = clickedThing({ x: 120, y: 120 }, before);
		assert.ok(clicked);
		const first: Mark = { ...clicked, text: "Blue" };
		const wider: Mark = { ...widerThing(clicked, before), text: "All" };
		const box: Mark = { kind: "box", from: { x: 110, y: 110 }, to: { x: 130, y: 130 }, text: "" };

		const marks = marksAmong(after, { marks: [first, wider, box], before });

		const button = { kind: "thing", at: { x: 120, y: 120 }, name: 'button "Add"', text: "Blue" };
		assert.deepEqual(marks, [{ ...button, area: { left: 110, top: 110, width: 80, height: 30 } }, wider, box]);
	});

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
