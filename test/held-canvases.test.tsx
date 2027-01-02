// What a held page says of its canvases, each 400 × 300 at the window's corner with a hint and, in one case, a dialog
// over it. In a page, for how its elements lie over each other.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { componentPage } from "@earendil-works/pi-roam/v1/testing/component";
import type { CanvasReader, DrawnAt } from "../contract.web.ts";
import { drawnUnder } from "../held-canvases.ts";
import { namedParts } from "../page-parts.ts";
import type { Area } from "../part.ts";

const spot = (left: number, top: number): Area => ({ left, top, width: 0, height: 0 });
const reader = (name: string, hold: CanvasReader["hold"]): CanvasReader => ({ reader: `test.${name}`, hold });

describe("what the canvases of a held page show", () => {
	/** A page with a canvas and `over` after it, as `readers` tell of it. */
	const held = (over: string, readers: readonly CanvasReader[]): DrawnAt => {
		const stage = document.createElement("div");
		stage.style.cssText = "position: fixed; inset: 0; background: white";
		stage.innerHTML = `<canvas style="position: absolute; left: 0; top: 0; width: 400px; height: 300px"></canvas>
			<span style="position: absolute; left: 0; top: 280px">Tap the part</span>${over}`;
		document.body.append(stage);
		return drawnUnder(namedParts(document).canvases, readers);
	};
	const BRACKET = reader("part", () => () => ['"Bracket"']);

	it("GIVEN a dialog over a canvas, named by its heading as Roam's are WHEN marks are asked THEN only those beside it are about the canvas", async () => {
		await componentPage();
		const drawnAt = held(
			`<div role="dialog" aria-labelledby="title" style="position: absolute; left: 100px; top: 100px; width: 200px; height: 100px"><h2 id="title">Choose a file</h2></div>`,
			[BRACKET],
		);

		assert.deepEqual(drawnAt(spot(50, 50)), ['"Bracket"']);
		assert.deepEqual(drawnAt(spot(10, 285)), ['"Bracket"'], "under a hint");
		assert.deepEqual(drawnAt(spot(150, 150)), []);
	});

	it("GIVEN plugins that fail at the press or when asked, and one that doesn't know the canvas WHEN a mark is asked THEN the others still tell", async () => {
		await componentPage({ expectErrors: "two readers fail" });
		const fail = (): never => {
			throw new Error("broken");
		};

		const drawnAt = held("", [
			reader("one", fail),
			reader("two", () => fail),
			reader("three", () => undefined),
			BRACKET,
		]);

		assert.deepEqual(drawnAt(spot(50, 50)), ['"Bracket"']);
	});
});
