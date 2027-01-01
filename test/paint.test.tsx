// What is bright and what is dimmed on the held page, on a canvas smaller than the page, as in a large window.
import assert from "node:assert/strict";
import { it } from "node:test";
import { componentPage } from "@earendil-works/pi-roam/v1/testing/component";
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
