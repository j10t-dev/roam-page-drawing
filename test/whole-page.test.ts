// The button on a real page of Roam: what it opens, where the drawing goes by default, and that a reload loses nothing.
// With PI_ROAM_SHOTS set, it also saves the README's picture there.
import assert from "node:assert/strict";
import { cp, mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, sessionOf, until, withTicks } from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import { WidgetKind } from "@earendil-works/pi-roam/v1/html-widgets";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	DESKTOP,
	ids,
	type OpenedPage,
	openPage,
	owner,
	TEST_MODEL_PROVIDER,
	testModelProvider,
} from "@earendil-works/pi-roam/v1/testing";
import { Ticks } from "../contract.ts";
import { TickStore } from "../tick-store.ts";

const BUTTON = "[data-page-drawing-button]";
const PICTURE = "[data-page-drawing] canvas";
const NOTE = '[data-page-drawing] textarea[aria-label="Your note on 1"]';
const MESSAGE = '[data-page-drawing] textarea[aria-label="Your message"]';

let folder: string;
let page: OpenedPage;

before(async () => {
	// A test server takes a plugin from a folder without `node_modules`.
	const root = fileURLToPath(new URL("../", import.meta.url));
	folder = await mkdtemp(join(tmpdir(), "page-drawing-"));
	for (const name of await readdir(root))
		if (/\.(ts|tsx|css|json)$/.test(name) && name !== "package-lock.json")
			await cp(join(root, name), join(folder, name));
	page = await openPage({ plugins: [folder, TEST_MODEL_PROVIDER], as: owner, viewport: DESKTOP }, context);
});
after(async () => {
	await page?.close(context);
	await rm(folder, { recursive: true, force: true });
});

it("GIVEN an open session WHEN the page is drawn on and loaded again THEN the drawing is still there, going to that session", async () => {
	const { browser } = page;
	const session = await page.server.host.root(async (ctx) => {
		const things = await ctx.get(Things, {});
		const by = { kind: "person", person: page.as.person } as const;
		const project = await makeWorkspace(
			things,
			Project,
			{ workspace: await things.pi({}, ctx), name: "Garden", input: { folder }, by },
			ctx,
		);
		const made = await Promise.all(
			["Plan the beds", "Order seeds"].map((name) =>
				makeWorkspace(
					things,
					SessionWorkspace,
					{ workspace: project.workspace, name, input: { model: null }, by },
					ctx,
				),
			),
		);
		return made[0]?.workspace;
	}, context);
	await page.open(`/at/w/${session}?from=pi.coding.app`);
	await browser.wait(`document.querySelector("[data-coding-pi-mark]") !== null`);

	await browser.click(BUTTON);
	await browser.settled(PICTURE);
	const home = await placeOf("[data-coding-pi-mark]");
	// From the middle of the page, as an arrow, to just above the Pi symbol.
	await browser.click("[data-page-drawing] [role=group] button:nth-child(2)");
	await browser.drag(PICTURE, home.x, home.y - 30);
	await browser.type(NOTE, "A small usage bar");
	await browser.enter();
	await browser.type(MESSAGE, "For both plans, please.");
	if (process.env.PI_ROAM_SHOTS !== undefined)
		await browser.screenshot(join(process.env.PI_ROAM_SHOTS, "drawing.png"));
	// Before its picture is kept too, the browser asks whether to leave.
	await browser.wait(`Object.keys(localStorage).some((name) => name.includes("still-page"))`);
	await browser.reload();
	await browser.click(BUTTON);
	await browser.settled(PICTURE);

	assert.match(await browser.text("[data-page-drawing] ul"), /^1 Arrow · A small usage bar$/);
	assert.equal(
		await browser.evaluate(`document.querySelector(${JSON.stringify(MESSAGE)}).value`),
		"For both plans, please.",
	);
	await browser.wait(
		`document.querySelector("[data-page-drawing] [role=combobox]").textContent === "Plan the beds · Garden"`,
	);
	// The next case starts with a page of its own.
	await browser.click('[data-page-drawing] button[aria-label="Throw the drawing away"]');
	assert.deepEqual(browser.errors.splice(0), []);
});

it("GIVEN a spot for words where nothing was written WHEN the drawing is closed THEN nothing waits, and the button draws on the page as it is now", async () => {
	const { browser } = page;
	const name = () => browser.evaluate<string>(`document.querySelector("${BUTTON}").ariaLabel`);
	const before = await name();
	await browser.click(BUTTON);
	await browser.settled(PICTURE);
	await browser.click("[data-page-drawing] [role=group] button:nth-child(4)");
	await browser.click(PICTURE);
	await browser.wait(`document.querySelector(${JSON.stringify(NOTE)}) !== null`);

	await browser.escape();
	await browser.wait(`document.querySelector(${JSON.stringify(NOTE)}) === null`);
	await browser.escape();

	await browser.wait(`document.querySelector("[data-page-drawing]") === null`);
	assert.equal(await name(), before);
});

it("GIVEN a browser without room for the page's picture WHEN it is drawn on THEN leaving the page asks first, as a reload would lose the drawing", async () => {
	const { browser } = page;
	await browser.evaluate(`(() => {
		const set = Storage.prototype.setItem;
		Storage.prototype.setItem = function (name, value) {
			if (name.includes("still-page")) { window.refused = true; throw new DOMException("full", "QuotaExceededError"); }
			set.call(this, name, value);
		};
		window.giveRoom = () => { Storage.prototype.setItem = set; };
	})()`);
	await browser.click(BUTTON);
	await browser.settled(PICTURE);
	await browser.click(PICTURE);
	await browser.type(NOTE, "Wider");
	await browser.enter();
	await browser.wait("window.refused === true");
	await new Promise((drawn) => setTimeout(drawn, 300));

	const asks = await browser.evaluate(`(() => {
		const leaving = new Event("beforeunload", { cancelable: true });
		dispatchEvent(leaving);
		return leaving.defaultPrevented;
	})()`);

	assert.equal(asks, true);
	await browser.evaluate("window.giveRoom()");
	await browser.click('[data-page-drawing] button[aria-label="Throw the drawing away"]');
	assert.deepEqual(browser.errors.splice(0), []);
});

it("GIVEN a widget open beside the chat WHEN a button in it is clicked on the held page THEN its name, its parts and its picture are on the page", async () => {
	const { browser } = page;
	// Without a doctype, scrolled down, with a header that sticks and a picture only the widget itself can read.
	const html = `<style>body{margin:0;background:rgb(0,128,0)}header{position:sticky;top:0;height:20px;background:rgb(255,0,0)}button,img{position:absolute;top:540px;width:120px;height:60px;border:0}button{left:40px;background:rgb(0,0,255)}img{left:200px}</style><header></header><div style="height:3000px"></div><button>Done</button><img alt=""><script>const c=document.createElement("canvas");c.width=c.height=9;const g=c.getContext("2d");g.fillStyle="rgb(255,0,0)";g.fillRect(0,0,9,9);c.toBlob((b)=>{document.querySelector("img").src=URL.createObjectURL(b)});scrollTo(0,500)</script>`;
	const { session, widget } = await page.server.host.root(async (ctx) => {
		const things = await ctx.get(Things, {});
		const by = { kind: "person", person: page.as.person } as const;
		const workspace = await things.pi({}, ctx);
		const made = await makeWorkspace(
			things,
			SessionWorkspace,
			{ workspace, name: "Plans", input: { model: null }, by },
			ctx,
		);
		const thing = await things.make(
			{ workspace: made.workspace, kind: WidgetKind.name, name: "Tracker", input: { html }, by },
			ctx,
		);
		return { session: made.workspace, widget: thing.thing };
	}, context);
	await page.open(`/at/w/${session}/t/${widget}?from=pi.coding.app`);
	const frame = "iframe[data-html-widgets-frame]";
	await browser.wait(`document.querySelector(${JSON.stringify(frame)}) !== null`);
	await page.server.host.root(async (ctx) => {
		const held = withTicks(await ctx.get(WidgetKind.contract, { workspace: session, thing: widget }), "write");
		assert.ok(held);
		await until(held.frames, (rows) => rows.some(({ visible }) => visible), ctx);
	}, context);

	await browser.click(BUTTON);
	await browser.settled(PICTURE);
	const live = await browser.box(frame);
	const still = await browser.box(PICTURE);
	const scale = still.width / DESKTOP.width;
	const at = { x: still.x + (live.x + 60) * scale, y: still.y + (live.y + 60) * scale };
	const colourAt = (x: number, y: number): Promise<number[]> =>
		browser.evaluate(`(() => {
			const canvas = document.querySelector(${JSON.stringify(PICTURE)});
			const scale = canvas.width / ${DESKTOP.width};
			const pen = canvas.getContext("2d");
			return [...pen.getImageData(${live.x + x} * scale, ${live.y + y} * scale, 1, 1).data].slice(0, 3);
		})()`);
	// The page's copy stands there until its picture does.
	await browser.wait(`document.querySelector("[data-page-drawing-copy]") === null`);
	const [red = 255, green = 0] = await colourAt(20, 30);
	const [, , blue = 0] = await colourAt(150, 90);
	const [stuck = 0] = await colourAt(300, 10);
	const [drawn = 0] = await colourAt(260, 70);
	const faults = await page.server.host.root(async (ctx) => {
		const held = withTicks(await ctx.get(WidgetKind.contract, { workspace: session, thing: widget }), "write");
		assert.ok(held);
		return (await until(held.errors, () => true, ctx)).errors;
	}, context);
	for (const type of ["mouseMoved", "mousePressed", "mouseReleased"])
		await browser.call("Input.dispatchMouseEvent", { type, ...at, button: "left", buttons: 1, clickCount: 1 });
	await browser.wait(`document.querySelector(${JSON.stringify(NOTE)}) !== null`);

	assert.match(await browser.text("[data-page-drawing] ul"), /^1 Clicked · button "Done"$/);
	assert.ok(red < 30 && Math.abs(green - 128) < 12, "the widget's ground is green");
	assert.ok(blue > 225, "the button stands where it was scrolled to");
	assert.ok(stuck > 225 && drawn > 225, "the header and the picture are there");
	assert.deepEqual(faults, [], "the look left no fault with the widget");
	await browser.click('[data-page-drawing] button[aria-label="Throw the drawing away"]');
	assert.deepEqual(browser.errors.splice(0), []);
});

it("GIVEN a page whose picture isn't drawn yet WHEN it is drawn on and sent THEN both are taken at once, a picture that fails brings the drawing back, and it goes with the next", async () => {
	const { browser } = page;
	const session = await page.server.host.root(async (ctx) => {
		const things = await ctx.get(Things, {});
		const by = { kind: "person", person: page.as.person } as const;
		const input = { model: null };
		const args = { workspace: await things.pi({}, ctx), name: "Hasty", input, by };
		return (await makeWorkspace(things, SessionWorkspace, args, ctx)).workspace;
	}, context);
	await page.open(`/at/w/${session}?from=pi.coding.app`);
	await browser.wait(`document.querySelector("[data-coding-pi-mark]") !== null`);
	await browser.evaluate(`(() => {
		const decode = Image.prototype.decode;
		const first = new Promise((_, fail) => { window.failFirst = () => fail(new Error("no room")); });
		Image.prototype.decode = function () { Image.prototype.decode = decode; return first; };
	})()`);

	await browser.click(BUTTON);
	await browser.settled(PICTURE);
	// What is drawn on shows each thing right where its picture will.
	const mark = "[data-coding-pi-mark]";
	const expected = await placeOf(mark);
	const shown = await browser.evaluate<{ x: number; y: number }>(`(() => {
		const copy = document.querySelector("[data-page-drawing-copy]").shadowRoot.querySelector(${JSON.stringify(mark)});
		const { left, top, width, height } = copy.getBoundingClientRect();
		return { x: left + width / 2, y: top + height / 2 };
	})()`);
	assert.ok(Math.hypot(shown.x - expected.x, shown.y - expected.y) < 1, JSON.stringify({ shown, expected }));
	await browser.click(PICTURE);
	await browser.type(NOTE, "Make this wider");
	await browser.enter();
	await browser.wait(`document.querySelector("[data-page-drawing-send]:not([disabled])") !== null`);
	await browser.click("[data-page-drawing-send]");
	await browser.wait(`document.querySelector("[data-page-drawing]")?.checkVisibility() === false`);
	assert.match(await browser.text("body"), /Sending your drawing to Hasty…/);
	const list = "[data-transcript-user] [data-page-drawing-notes]";
	assert.equal(await browser.evaluate(`document.querySelector(${JSON.stringify(list)})`), null);
	await browser.evaluate("window.failFirst()");
	await browser.wait(`document.querySelector("[data-page-drawing]").checkVisibility()`);
	assert.match(await browser.text("[data-page-drawing]"), /1 Clicked · Make this wider[\s\S]*no room/);
	await browser.click("[data-page-drawing-send]");

	await browser.wait(
		`document.querySelector(${JSON.stringify(list)})?.textContent === "0 of 1 done1. Make this wider"`,
	);
	assert.deepEqual(browser.errors.splice(0), []);
});

it("GIVEN a note sent to a session WHEN its agent ticks it off THEN the message in the chat shows it open, then done with the agent's line", async () => {
	const { browser } = page;
	const session = await page.server.host
		.root(async (ctx) => {
			const things = await ctx.get(Things, {});
			return things.pi({}, ctx);
		}, context)
		.then(async (workspace) => {
			const provider = await testModelProvider(page.server, { workspace, by: page.as, script: ["Seen."] }, context);
			const model = { provider, model: ids.model("faux-1"), thinking: "off" } as const;
			return page.server.host.root(async (ctx) => {
				const by = { kind: "person", person: page.as.person } as const;
				const args = { workspace, name: "Ticks", input: { model }, by };
				return sessionOf((await makeWorkspace(await ctx.get(Things, {}), SessionWorkspace, args, ctx)).workspace);
			}, context);
		});
	await page.open(`/at/w/${session}?from=pi.coding.app`);
	await browser.wait(`document.querySelector("[data-coding-pi-mark]") !== null`);
	await browser.click(BUTTON);
	await browser.settled(PICTURE);
	await browser.click(PICTURE);
	await browser.type(NOTE, "Make this wider");
	await browser.enter();
	await browser.click("[data-page-drawing] button[data-page-drawing-send]");

	const list = "[data-transcript-user] [data-page-drawing-notes]";
	await browser.wait(
		`document.querySelector(${JSON.stringify(list)})?.textContent === "0 of 1 done1. Make this wider"`,
	);
	const drawing = await browser.evaluate<string>(
		`document.querySelector(${JSON.stringify(list)}).dataset.pageDrawingNotes`,
	);
	// The agent was given the notes by now: without them there is nothing to tick off.
	await (await page.server.client(page.as, context)).root(async (ctx) => {
		const ticks = await ctx.get(Ticks, { session, drawing });
		await until(ticks.notes, ({ rows }) => rows.length === 1, ctx);
	}, context);
	await page.server.host.root(
		async (ctx) =>
			(await ctx.get(TickStore, {})).done({ session, drawing, number: 1, did: "It is 300 wide now." }, ctx),
		context,
	);

	await browser.wait(
		`document.querySelector(${JSON.stringify(list)})?.textContent === "1 of 1 done1. Make this widerIt is 300 wide now."`,
	);
	assert.deepEqual(browser.errors.splice(0), []);
});

/** Where the middle of the page's first `selector` is in the window while the page is held still. */
async function placeOf(selector: string): Promise<{ readonly x: number; readonly y: number }> {
	const live = await page.browser.box(selector);
	const still = await page.browser.box(PICTURE);
	const scale = still.width / DESKTOP.width;
	return { x: still.x + (live.x + live.width / 2) * scale, y: still.y + (live.y + live.height / 2) * scale };
}
