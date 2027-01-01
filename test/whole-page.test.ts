// The button on a real page of Roam: what it opens, where the drawing goes by default, and that a reload loses nothing.
// With PI_ROAM_SHOTS set, it also saves the README's picture there.
import assert from "node:assert/strict";
import { cp, mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, until, withTicks } from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import { WidgetKind } from "@earendil-works/pi-roam/v1/html-widgets";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { DESKTOP, type OpenedPage, openPage, owner } from "@earendil-works/pi-roam/v1/testing";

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
	page = await openPage({ plugins: [folder], as: owner, viewport: DESKTOP }, context);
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
	await browser.reload();
	await browser.click(BUTTON);
	await browser.settled(PICTURE);

	assert.match(await browser.text("[data-page-drawing] ul"), /^1 Arrow · A small usage bar$/);
	assert.equal(
		await browser.evaluate(`document.querySelector(${JSON.stringify(MESSAGE)}).value`),
		"For both plans, please.",
	);
	assert.equal(await browser.text("[data-page-drawing] option:checked"), "Plan the beds · Garden");
	// The next case starts with a page of its own.
	await browser.click('[data-page-drawing] button[aria-label="Throw the drawing away"]');
	assert.deepEqual(browser.errors.splice(0), []);
});

it("GIVEN a widget open beside the chat WHEN a button in it is clicked on the held page THEN its name, its parts and its picture are on the page", async () => {
	const { browser } = page;
	const html = `<!doctype html><style>body{margin:0;background:rgb(0,128,0)}button{position:absolute;left:40px;top:40px;width:120px;height:60px;border:0;background:rgb(0,0,255)}</style><div style="height:3000px"></div><button>Done</button><script>document.querySelector("button").style.top="540px";scrollTo(0,500)</script>`;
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
	const [red = 255, green = 0] = await colourAt(20, 20);
	const [, , blue = 0] = await colourAt(150, 90);
	for (const type of ["mouseMoved", "mousePressed", "mouseReleased"])
		await browser.call("Input.dispatchMouseEvent", { type, ...at, button: "left", buttons: 1, clickCount: 1 });
	await browser.wait(`document.querySelector(${JSON.stringify(NOTE)}) !== null`);

	assert.match(await browser.text("[data-page-drawing] ul"), /^1 Clicked · button "Done"$/);
	assert.ok(red < 30 && Math.abs(green - 128) < 12, "the widget's ground is green");
	assert.ok(blue > 225, "the button stands where it was scrolled to");
	assert.deepEqual(browser.errors.splice(0), []);
});

/** Where the middle of the page's first `selector` is in the window while the page is held still. */
async function placeOf(selector: string): Promise<{ readonly x: number; readonly y: number }> {
	const live = await page.browser.box(selector);
	const still = await page.browser.box(PICTURE);
	const scale = still.width / DESKTOP.width;
	return { x: still.x + (live.x + live.width / 2) * scale, y: still.y + (live.y + live.height / 2) * scale };
}
