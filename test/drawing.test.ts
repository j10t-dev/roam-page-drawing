// What an agent reads about a drawing. The page is a small one: a sidebar with a list, free room and a foot with two
// buttons, and a chat beside it.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { type Drawing, drawingMessage, type Mark, shortPlace } from "../drawing.ts";
import type { Part } from "../page-parts.ts";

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
const drawn = (marks: readonly Mark[], rest: Partial<Drawing> = {}): Pick<Drawing, "marks" | "kept" | "sentence"> => ({
	marks: [...marks],
	kept: null,
	sentence: "",
	...rest,
});
const ABOVE_THE_FOOT: Mark = { kind: "box", from: { x: 290, y: 745 }, to: { x: 10, y: 720 } };

describe("what an agent reads about a drawing", () => {
	it("GIVEN a box on free room WHEN it is sent THEN the message has the sentence, the page, what is around it and what is next to it", () => {
		assert.equal(
			drawingMessage(drawn([ABOVE_THE_FOOT], { sentence: " A usage bar here. " }), PAGE),
			[
				"A usage bar here.",
				"The picture is a page of Pi Roam with my drawing on it. The page was 1000 × 800 px, at `/w/pi/work`.",
				"My marks, by the number beside each. Places are in the page's pixels, from its top left corner. A `data-…` name is an attribute in the markup of Roam or one of its plugins: search their source for it to find the component.",
				'1. A box, X 10 to 290, Y 720 to 745.\n   Inside: `data-coding-places`, in sidebar "Projects" (`data-coding-sidebar`).\n   Nearest: above link "Home" (`data-coding-pi-mark`).',
			].join("\n\n"),
		);
	});

	it("GIVEN a box around the foot WHEN it is sent THEN what it covers is named, by the outermost parts", () => {
		const message = drawingMessage(drawn([{ kind: "box", from: { x: 0, y: 748 }, to: { x: 300, y: 800 } }]), PAGE);
		assert.match(message, /Under it: link "Home" \(`data-coding-pi-mark`\), button "Settings"\.$/);
	});

	it("GIVEN an arrow WHEN it is sent THEN the place is that of its tip", () => {
		const message = drawingMessage(drawn([{ kind: "arrow", from: { x: 600, y: 400 }, to: { x: 25, y: 775 } }]), PAGE);
		assert.match(
			message,
			/1\. An arrow from X 600, Y 400 to X 25, Y 775\. .*\n {3}Inside: link "Home" \(`data-coding-pi-mark`\), in `data-coding-rail-foot`, in sidebar "Projects"/,
		);
	});

	it("GIVEN a page cut to its sidebar WHEN it is sent THEN nothing cut off is named and the other marks keep their numbers", () => {
		const message = drawingMessage(
			drawn([{ kind: "words", at: { x: 400, y: 60 }, text: "not this" }, ABOVE_THE_FOOT], {
				kept: { left: 0, top: 0, width: 300, height: 800 },
			}),
			PAGE,
		);
		assert.match(message, / It was cut to X 0 to 300, Y 0 to 800\./);
		assert.match(message, /\n2\. A box/);
		assert.doesNotMatch(message, /not this|Secret plan|Chat/);
	});

	it("GIVEN a spot beside a part, in no column with it WHEN it is sent THEN that part still says where it is", () => {
		const message = drawingMessage(drawn([{ kind: "words", at: { x: 60, y: 740 }, text: "bar" }]), PAGE);
		assert.match(message, /Nearest: above link "Home" \(`data-coding-pi-mark`\)/);
	});

	it("GIVEN a mark WHEN it is listed for the person THEN its place is the named part around it and the nearest one", () => {
		assert.equal(shortPlace(ABOVE_THE_FOOT, PAGE.parts), 'sidebar "Projects", above link "Home"');
	});
});
