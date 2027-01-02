// What the picture of a page shows, and what its parts are called, on a made page whose colours can be read back.
import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { componentPage } from "@earendil-works/pi-roam/v1/testing/component";
import { clickedThing, widerThing } from "../drawing.ts";
import { namedParts } from "../page-parts.ts";
import { heldPage, inPixels, PageStyles, pagePicture, pictureOf } from "../page-picture.ts";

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
	const scale = picture.width / window.innerWidth;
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

		const picture = await pagePicture("█████");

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

		const picture = await pagePicture("█████");

		assert.deepEqual(colourAt(picture, 50, 50), BLUE);
	});

	it("GIVEN rows out of view whose height the browser only guesses WHEN the page is pictured THEN those in view stand where they stood", async () => {
		await shown((stage) => {
			const list = box("position: absolute; left: 0; top: 0; width: 100px; height: 100px; overflow: auto");
			for (let row = 0; row < 400; row++) {
				const lazy = box("content-visibility: auto; contain-intrinsic-size: auto 33px");
				lazy.append(box(`height: 50px; background: ${row % 2 === 0 ? "red" : "blue"}`));
				list.append(lazy);
			}
			stage.append(list);
			requestAnimationFrame(() => list.scrollTo(0, 7010));
		});
		await new Promise((painted) => setTimeout(painted, 300));
		const heights = [5, 25, 45, 65, 85];
		const live = heights.map((y) => {
			const row = document.elementFromPoint(50, y);
			assert.ok(row instanceof HTMLElement);
			return row.style.background;
		});

		const picture = await pagePicture("█████");

		assert.deepEqual(
			heights.map((y) => (colourAt(picture, 50, y)[0] === 255 ? "red" : "blue")),
			live,
		);
	});

	it("GIVEN a rule a script added and a header that sticks WHEN the page is pictured THEN both show as they do", async () => {
		await shown((stage) => {
			const styles = document.createElement("style");
			styles.textContent = "[data-test-stage] .added { height: 50px }";
			const list = box("position: absolute; left: 0; top: 0; width: 100px; height: 100px; overflow: auto");
			const header = box("position: sticky; top: 0; height: 20px; background: green");
			const added = box("margin-top: 100px");
			added.className = "added";
			list.append(header, added, box("height: 900px"));
			stage.append(styles, list);
			requestAnimationFrame(() => {
				styles.sheet?.insertRule("[data-test-stage] .added { background: blue }");
				list.scrollTo(0, 90);
			});
		});
		await new Promise((painted) => setTimeout(painted, 200));

		const picture = await pagePicture("█████");

		assert.deepEqual([colourAt(picture, 50, 10), colourAt(picture, 50, 60)], [GREEN, BLUE]);
	});

	it("GIVEN lengths in parts of the window WHEN a picture of another size is made THEN they stay as long as they were", () => {
		assert.equal(
			inPixels(".a{height:calc(100dvh - 2.5vw);width:50vmin} .b-10vh{color:#10a}", { width: 2000, height: 1000 }),
			".a{height:calc(1000px - 50px);width:500px} .b-10vh{color:#10a}",
		);
	});

	it("GIVEN a ticked box and text behind a part's own wall WHEN the page is pictured THEN the tick is there and the other says it can't be shown", async () => {
		await shown((stage) => {
			const ticked = box(
				"position: absolute; left: 0; top: 0; width: 100px; height: 100px; margin: 0; appearance: none",
				"input",
			) as HTMLInputElement;
			ticked.type = "checkbox";
			const styles = document.createElement("style");
			const sheet = new CSSStyleSheet();
			sheet.replaceSync("[data-test-stage] input:checked { background: blue }");
			document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
			const walled = box("position: absolute; left: 200px; top: 0; width: 200px; height: 100px");
			walled.attachShadow({ mode: "open" }).append("Draft");
			stage.append(styles, ticked, walled);
			ticked.checked = true;
		});

		const picture = await pagePicture("█████");

		assert.deepEqual(colourAt(picture, 50, 50), BLUE);
		assert.notDeepEqual(colourAt(picture, 390, 90), [255, 255, 255]);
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

		const picture = await pagePicture("█████");

		assert.deepEqual(colourAt(picture, 50, 50), GREEN);
		// What it says is written across its middle.
		assert.ok((colourAt(picture, 250, 50)[0] ?? 255) < 170);
		assert.deepEqual(colourAt(picture, 450, 50), RED);
	});
	it("GIVEN a 3D drawing its program doesn't keep WHEN the page is pictured THEN the drawing is in it and its canvas is styled as before", async () => {
		const style = "position: absolute; left: 0; top: 0; width: 100px; height: 100px";
		const canvas = box(style, "canvas") as HTMLCanvasElement;
		await shown((stage) => {
			stage.append(canvas);
			const drawing = canvas.getContext("webgl2");
			assert.ok(drawing);
			// As a 3D viewer draws: only when something changed, here its size.
			new ResizeObserver(() => {
				drawing.clearColor(0, 128 / 255, 0, 1);
				drawing.clear(drawing.COLOR_BUFFER_BIT);
			}).observe(canvas);
		});
		await new Promise((painted) => setTimeout(painted, 200));
		const written = canvas.getAttribute("style");

		const picture = await pagePicture("█████");

		assert.deepEqual(colourAt(picture, 50, 50), GREEN);
		assert.equal(canvas.getAttribute("style"), written);
	});

	it("GIVEN a held page WHEN the page then changes, scrolls and draws something else THEN its picture shows what was there", async () => {
		const list = box("position: absolute; left: 0; top: 0; width: 100px; height: 100px; overflow: auto");
		const canvas = Object.assign(box("position: absolute; left: 100px; top: 0", "canvas"), {
			width: 100,
			height: 100,
		});
		const fill = (colour: string): void => {
			const pen = (canvas as HTMLCanvasElement).getContext("2d");
			assert.ok(pen);
			pen.fillStyle = colour;
			pen.fillRect(0, 0, 100, 100);
		};
		const plain = box("position: absolute; left: 200px; top: 0; width: 100px; height: 100px; background: blue");
		await shown((stage) => {
			list.append(box("height: 300px; background: blue"), box("height: 300px; background: red"));
			stage.append(list, canvas, plain);
			fill("blue");
		});

		const held = heldPage();
		list.scrollTo(0, 300);
		fill("red");
		plain.style.background = "red";
		const picture = await pictureOf(held, { notShown: "█████", styles: new PageStyles() });

		assert.deepEqual(
			[50, 150, 250].map((x) => colourAt(picture, x, 50)),
			[BLUE, BLUE, BLUE],
		);
	});

	it("GIVEN a header that sticks within one that sticks WHEN the page is pictured THEN both stand where they were held, and are as they were", async () => {
		const outer = box("position: sticky; top: 0; height: 60px; background: red");
		const inner = box("position: sticky; top: 20px; height: 20px; margin-top: 10px; background: blue");
		await shown((stage) => {
			const list = box("position: absolute; left: 0; top: 0; width: 100px; height: 100px; overflow: auto");
			outer.append(box("height: 1px"), inner);
			list.append(box("height: 50px"), outer, box("height: 900px"));
			stage.append(list);
			list.scrollTo(0, 200);
		});
		const before = [outer.style.cssText, inner.style.cssText];
		const middleOf = (element: HTMLElement): number => {
			const { top, height } = element.getBoundingClientRect();
			return top + height / 2;
		};

		const picture = await pagePicture("█████");

		assert.deepEqual(colourAt(picture, 50, middleOf(inner)), BLUE);
		assert.deepEqual(colourAt(picture, 50, outer.getBoundingClientRect().top + 2), RED);
		assert.deepEqual([outer.style.cssText, inner.style.cssText], before);
	});

	it("GIVEN a blank canvas that nothing draws on WHEN the page is pictured THEN it shows what is behind it", async () => {
		await shown((stage) => {
			stage.append(
				box("position: absolute; left: 0; top: 0; width: 100px; height: 100px; background: red"),
				box("position: absolute; left: 0; top: 0; width: 100px; height: 100px", "canvas"),
				box("display: none", "canvas"),
			);
		});

		const picture = await pagePicture("█████");

		assert.deepEqual(colourAt(picture, 50, 50), RED);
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

		const { parts } = namedParts(document);

		const at = parts.findIndex(({ mark }) => mark === "data-test-rail-foot");
		assert.deepEqual(parts.slice(at), [
			{ name: "", mark: "data-test-rail-foot", area: { left: 10, top: 20, width: 200, height: 40 }, within: at - 1 },
			{ name: 'button "Go"', mark: "", area: { left: 10, top: 20, width: 50, height: 20 }, within: at },
		]);
	});
});

describe("what a click on a page takes", () => {
	/** Puts `html` on a page, and answers what a click on the words `words` in it takes, then each click on the same spot. */
	const clicksOn = (html: string, words: string, clicks: number): string[] => {
		for (const stage of document.querySelectorAll("[data-test-stage]")) stage.remove();
		const stage = document.createElement("div");
		stage.dataset.testStage = "";
		stage.style.cssText = "position: fixed; inset: 0; background: white";
		stage.innerHTML = html;
		document.body.append(stage);
		const walker = document.createTreeWalker(
			document.querySelector("[data-test-stage]") as Node,
			NodeFilter.SHOW_TEXT,
		);
		while (walker.nextNode() && !walker.currentNode.textContent?.includes(words));
		const range = document.createRange();
		range.selectNodeContents(walker.currentNode);
		const { left, top, height } = range.getBoundingClientRect();
		const { parts } = namedParts(document);
		const taken: string[] = [];
		let thing = clickedThing({ x: left + 5, y: top + height / 2 }, parts);
		for (let click = 1; thing !== undefined && click <= clicks; click++) {
			taken.push(thing.name);
			thing = widerThing(thing, parts);
		}
		return taken;
	};
	/** A question as Roam draws it: steps to tick, and choices of three lines. */
	const QUESTION = `
		<form data-test-question-form style="width: 600px">
			<div data-test-question-parts style="display: grid">
				<label id="s1" style="display: flex"><span role="checkbox" aria-labelledby="s1" style="display: flex; width: 20px; height: 20px"></span><input type="checkbox" aria-hidden="true" style="position: absolute; opacity: 0"><span><span>Open the plan.</span></span></label>
				<label id="s2" style="display: flex"><span role="checkbox" aria-labelledby="s2" style="display: flex; width: 20px; height: 20px"></span><span><span>Walk past the beds.</span></span></label>
			</div>
			<div role="radiogroup" aria-label="Your answer">
				<label id="c1" style="display: flex"><span role="radio" aria-labelledby="c1" style="display: flex; width: 20px; height: 20px"></span><span style="display: flex"><span>By the shed<span style="display: block">Quick to dig.</span><span style="display: block"><span>Then:</span> I order seeds.</span></span></span></label>
				<label id="c2" style="display: flex"><span role="radio" aria-labelledby="c2" style="display: flex; width: 20px; height: 20px"></span><span style="display: flex"><span>By the fence<span style="display: block">Most sun.</span><span style="display: block">Then: I hire a digger.</span></span></span></label>
			</div>
			<textarea aria-label="Your own answer" placeholder="Or write your own"></textarea>
		</form>`;

	it("GIVEN a question with steps and choices WHEN one step, or any line of a choice, is clicked THEN that step or that whole choice is taken", async () => {
		await componentPage({ as: "owner" });
		assert.deepEqual(clicksOn(QUESTION, "Walk past", 1), ['tick box "Walk past the beds."']);
		assert.deepEqual(clicksOn(QUESTION, "I order seeds", 1), [
			'choice "By the shed Quick to dig. Then: I order seeds."',
		]);
	});

	it("GIVEN a taken choice WHEN the same spot is clicked again and again THEN each click takes one more around it, and after the largest it starts again", async () => {
		await componentPage({ as: "owner" });
		const taken = clicksOn(QUESTION, "Quick to dig", 4);
		assert.deepEqual(taken.slice(0, 2), [
			'choice "By the shed Quick to dig. Then: I order seeds."',
			'group "Your answer"',
		]);
		const all = clicksOn(QUESTION, "Quick to dig", 20);
		assert.ok(all.indexOf(all[0] ?? "", 1) >= 2, `it starts again: ${all.join(", ")}`);
	});

	it("GIVEN a table, a list and rows of plain boxes WHEN words in one are clicked THEN its row is taken", async () => {
		await componentPage({ as: "owner" });
		const plain = `<div class="row"><div>Rake</div><div>In the shed</div></div>`;
		const html = `<table><tr><td>Peas</td><td>March</td></tr><tr><td>Beans</td><td>May</td></tr></table>
			<ul><li><b>Dig</b> <span>today</span></li><li>Sow</li></ul>
			<section>${plain}${plain.replace("Rake", "Hoe")}</section>`;
		assert.deepEqual(clicksOn(html, "May", 1), ['row "Beans May"']);
		assert.deepEqual(clicksOn(html, "today", 1), ['line "Dig today"']);
		assert.deepEqual(clicksOn(html, "Hoe", 1), ['row "Hoe In the shed"']);
	});

	it("GIVEN a long text with lines, hidden words and capitals made by a style WHEN it is clicked THEN its name begins with the words as they are seen", async () => {
		await componentPage({ as: "owner" });
		const html = `<p style="width: 500px"><b style="text-transform: uppercase">Peas</b> and<br>beans<span style="display: none"> or not</span>,<span style="display: block">then</span>\n   ${"more words ".repeat(50)}</p>`;
		assert.deepEqual(clicksOn(html, "beans", 1), [
			'text "PEAS and beans, then more words more words more words more …"',
		]);
	});

	it("GIVEN a row that begins with many empty cells and a folded text WHEN it is clicked THEN its name is the words in view", async () => {
		await componentPage({ as: "owner" });
		const cells = "<i style='display: block'></i>".repeat(150);
		const html = `<ul><li>${cells}<details><summary>Peas</summary>Sow in March</details><textarea>Draft</textarea></li></ul>`;
		assert.ok(clicksOn(html, "Peas", 3).includes('line "Peas"'), clicksOn(html, "Peas", 3).join(", "));
	});

	it("GIVEN words in a box of no kind WHEN they are clicked THEN they are taken, and not all around them", async () => {
		await componentPage({ as: "owner" });
		const html = `<div data-test-big-part style="height: 500px"><div>Waiting for an answer</div></div>`;
		assert.deepEqual(clicksOn(html, "Waiting", 1), ['text "Waiting for an answer"']);
	});
});
