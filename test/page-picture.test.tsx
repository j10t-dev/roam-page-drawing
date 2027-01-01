// What the picture of a page shows, and what its parts are called, on a made page whose colours can be read back.
import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { componentPage } from "@earendil-works/pi-roam/v1/testing/component";
import { namedParts } from "../page-parts.ts";
import { pagePicture } from "../page-picture.ts";

const RED = [255, 0, 0];
const BLUE = [0, 0, 255];
const GREEN = [0, 128, 0];

/** Puts `build`'s elements on a page of a person, over everything else there. */
async function shown(build: (stage: HTMLElement) => void): Promise<void> {
	await componentPage({ as: "owner" });
	const stage = document.createElement("div");
	stage.dataset.testStage = "";
	stage.style.cssText = "position: fixed; inset: 0; background: white";
	build(stage);
	document.body.append(stage);
}

function box(style: string, tag = "div"): HTMLElement {
	const element = document.createElement(tag);
	element.style.cssText = style;
	return element;
}

/** The colour the picture has at `x`, `y` of the page. */
function colourAt(picture: HTMLCanvasElement, x: number, y: number): number[] {
	const scale = picture.width / document.documentElement.clientWidth;
	const pen = picture.getContext("2d");
	assert.ok(pen);
	return [...pen.getImageData(Math.round(x * scale), Math.round(y * scale), 1, 1).data].slice(0, 3);
}

afterEach(() => {
	for (const stage of document.querySelectorAll("[data-test-stage]")) stage.remove();
});

describe("the picture of a page", () => {
	it("GIVEN a list scrolled down WHEN the page is pictured THEN it shows what was scrolled to", async () => {
		await shown((stage) => {
			const list = box("position: absolute; left: 0; top: 0; width: 100px; height: 100px; overflow: auto");
			list.append(box("height: 300px; background: red"), box("height: 300px; background: blue"));
			stage.append(list);
			requestAnimationFrame(() => list.scrollTo(0, 300));
		});
		await new Promise((painted) => requestAnimationFrame(() => requestAnimationFrame(painted)));

		const picture = await pagePicture();

		assert.deepEqual(colourAt(picture, 50, 50), BLUE);
	});

	it("GIVEN rows the browser draws only near the window WHEN the page is pictured THEN those in view are in it", async () => {
		await shown((stage) => {
			const list = box("position: absolute; left: 0; top: 0; width: 100px; height: 100px; overflow: auto");
			for (let row = 0; row < 40; row++) {
				const lazy = box("content-visibility: auto; contain-intrinsic-size: auto 20px");
				lazy.append(box(`height: 100px; background: ${row === 39 ? "blue" : "red"}`));
				list.append(lazy);
			}
			stage.append(list);
			list.lastElementChild?.scrollIntoView();
		});
		await new Promise((painted) => requestAnimationFrame(() => requestAnimationFrame(painted)));
		for (const list of document.querySelectorAll("[data-test-stage] > div")) list.scrollTo(0, list.scrollHeight);
		await new Promise((painted) => requestAnimationFrame(() => requestAnimationFrame(painted)));

		const picture = await pagePicture();

		assert.deepEqual(colourAt(picture, 50, 50), BLUE);
	});

	it("GIVEN a canvas and a frame of another site WHEN the page is pictured THEN the drawing is there and the frame is an empty box", async () => {
		await shown((stage) => {
			const canvas = box(
				"position: absolute; left: 0; top: 0; width: 100px; height: 100px",
				"canvas",
			) as HTMLCanvasElement;
			const pen = canvas.getContext("2d");
			assert.ok(pen);
			pen.fillStyle = "green";
			pen.fillRect(0, 0, canvas.width, canvas.height);
			const frame = box("position: absolute; left: 200px; top: 0; width: 100px; height: 100px; border: 0", "iframe");
			frame.setAttribute("sandbox", "");
			stage.append(
				canvas,
				frame,
				box("position: absolute; left: 400px; top: 0; width: 100px; height: 100px; background: red"),
			);
		});

		const picture = await pagePicture();

		assert.deepEqual(colourAt(picture, 50, 50), GREEN);
		assert.notDeepEqual(colourAt(picture, 250, 50), [255, 255, 255]);
		assert.deepEqual(colourAt(picture, 450, 50), RED);
	});
});

describe("the named parts of a page", () => {
	it("GIVEN parts in wrappers without a box WHEN they are listed THEN each has its name, its mark and the part around it, and hidden ones are left out", async () => {
		await shown((stage) => {
			const wrapper = box("display: contents");
			const foot = box("position: absolute; left: 10px; top: 20px; width: 200px; height: 40px");
			foot.dataset.testRailFoot = "01a2d1ac-7345-733b-8f3d-8008d1b340f1";
			const button = Object.assign(
				box("display: block; width: 50px; height: 20px; padding: 0; border: 0", "button"),
				{
					textContent: "Go",
				},
			);
			const hidden = Object.assign(box("display: none", "button"), { textContent: "Gone" });
			foot.append(button, hidden);
			wrapper.append(foot);
			stage.append(wrapper);
		});

		const parts = namedParts(document);

		const at = parts.findIndex(({ mark }) => mark === "data-test-rail-foot");
		assert.deepEqual(parts.slice(at), [
			{ name: "", mark: "data-test-rail-foot", area: { left: 10, top: 20, width: 200, height: 40 }, within: at - 1 },
			{ name: 'button "Go"', mark: "", area: { left: 10, top: 20, width: 50, height: 20 }, within: at },
		]);
	});
});
