// What is bright and what is dimmed on the held page, on a canvas smaller than the page, as in a large window.
import assert from "node:assert/strict";
import { it } from "node:test";
import { componentPage } from "@earendil-works/pi-roam/v1/testing/component";
import type { Mark } from "../drawing.ts";
import { paint, paintUnsent } from "../paint.ts";

it("GIVEN a canvas smaller than the page WHEN a part at its far corner is sent THEN only that part stays bright", async () => {
	await componentPage({ as: "owner" });
	const page = Object.assign(document.createElement("canvas"), { width: 100, height: 50 });
	const white = page.getContext("2d");
	const pen = Object.assign(document.createElement("canvas"), { width: 100, height: 50 }).getContext("2d");
	assert.ok(white && pen);
	white.fillStyle = "white";
	white.fillRect(0, 0, 100, 50);

	paint(pen, { page, width: 400, marks: [] });
	paintUnsent(pen, { sent: { left: 200, top: 100, width: 200, height: 100 }, page: { width: 400, height: 200 } });

	const brightness = (x: number, y: number): number => pen.getImageData(x / 4, y / 4, 1, 1).data[0] ?? 0;
	assert.equal(brightness(300, 150), 255);
	assert.ok(brightness(100, 50) < 200);
	assert.ok(brightness(380, 50) < 200);
});

it("GIVEN two notes that start at nearly the same spot WHEN the marks are painted THEN neither covers the other", async () => {
	await componentPage({ as: "owner" });
	const page = Object.assign(document.createElement("canvas"), { width: 800, height: 600 });
	const pen = Object.assign(document.createElement("canvas"), { width: 800, height: 600 }).getContext("2d");
	assert.ok(pen);
	const first: Mark = { kind: "words", at: { x: 100, y: 100 }, text: "The first of two notes that are close" };
	const second: Mark = { kind: "words", at: { x: 106, y: 104 }, text: "The second of two notes that are close" };

	/** How many dots of the canvas are in the ink of marks. */
	const inked = (marks: readonly Mark[]): number => {
		paint(pen, { page, width: 800, marks });
		const { data } = pen.getImageData(0, 0, 800, 600);
		return data.filter((red, at) => at % 4 === 0 && red === 230 && data[at + 1] === 0 && data[at + 2] === 122).length;
	};

	const apart = inked([first]) + inked([second]);
	assert.ok(inked([first, second]) > 0.9 * apart);
});
