// A photo in a message on a real page of Roam: drawn on, and back in the message in place of the plain one.
// With PI_ROAM_SHOTS set, it also saves the README's picture there.
import assert from "node:assert/strict";
import { cp, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { DESKTOP, type OpenedPage, openPage, owner } from "@earendil-works/pi-roam/v1/testing";

const FIELD = "[data-composer-field]";
const DRAW = "[data-photo-drawing-button]";
const PHOTO = "[data-photo-drawing] canvas";
const USE = "[data-photo-drawing-use]";

let plugin: string;
let folder: string;
let page: OpenedPage;

before(async () => {
	const root = fileURLToPath(new URL("../", import.meta.url));
	plugin = await mkdtemp(join(tmpdir(), "page-drawing-"));
	for (const name of await readdir(root))
		if (/\.(ts|tsx|css|json)$/.test(name) && name !== "package-lock.json")
			await cp(join(root, name), join(plugin, name));
	folder = await mkdtemp(join(tmpdir(), "photos-"));
	page = await openPage({ plugins: [plugin], as: owner, viewport: DESKTOP }, context);
	await openChat();
});
after(async () => {
	await page?.close(context);
	await rm(plugin, { recursive: true, force: true });
	await rm(folder, { recursive: true, force: true });
});

it("GIVEN a message with a file that is no photo WHEN it has arrived THEN there is nothing to draw on, until a photo comes", async () => {
	const { browser } = page;
	await writeFile(join(folder, "notes.txt"), "beds");
	await attach("notes.txt");
	assert.equal(await browser.evaluate(`document.querySelector(${JSON.stringify(DRAW)}) === null`), true);

	await writeFile(join(folder, "bed.png"), await greenPhoto());
	await attach("bed.png");
	await browser.settled(DRAW);
});

it("GIVEN a photo in a message WHEN something on it is circled and used THEN the marked photo is in its place, and the plain file is as it was", async () => {
	const { browser } = page;
	await browser.type(`${FIELD} [contenteditable]`, "Look here");

	await browser.click(DRAW);
	await browser.settled(PHOTO);
	await browser.wait(`document.querySelector("${PHOTO}").width === 800`);
	await browser.click("[data-photo-drawing] [role=group] button:nth-child(3)");
	await browser.click(PHOTO);
	await browser.wait(`document.querySelector("[data-photo-drawing] textarea") !== null`);
	assert.equal(await browser.evaluate(`document.querySelector("${USE}").disabled`), true, "words without a word");
	await browser.escape();
	await browser.click("[data-photo-drawing] [role=group] button:nth-child(1)");
	const { x, y } = await browser.box(PHOTO);
	await browser.drag(PHOTO, x + 200, y + 100);
	assert.equal(await browser.evaluate(`document.querySelector("${USE}").disabled`), false);
	await browser.type("[data-photo-drawing] textarea", "this corner");
	await browser.enter();
	if (process.env.PI_ROAM_SHOTS !== undefined) await browser.screenshot(join(process.env.PI_ROAM_SHOTS, "photo.png"));
	await browser.click(USE);
	await browser.wait(`document.querySelector("[data-photo-drawing]") === null`);

	const message = await browser.text(FIELD);
	assert.match(message, /notes\.txt.*bed \(marked\)\.jpg.*Look here/s);
	assert.doesNotMatch(message, /bed\.png/);
	assert.deepEqual(await uploaded("bed.png"), await greenPhoto());
	const marked = await lookedAt(await uploaded("bed (marked).jpg"));
	assert.deepEqual([marked.width, marked.height], [800, 600]);
	assert.ok(marked.pink > 100, `${marked.pink} pink pixels`);
	assert.deepEqual(browser.errors.splice(0), []);
});

/** A chat in a project, shown with an empty message. */
async function openChat(): Promise<void> {
	const session = await page.server.host.root(async (ctx) => {
		const things = await ctx.get(Things, {});
		const by = { kind: "person", person: page.as.person } as const;
		const project = await makeWorkspace(
			things,
			Project,
			{ workspace: await things.pi({}, ctx), name: "Garden", input: { folder }, by },
			ctx,
		);
		const made = await makeWorkspace(
			things,
			SessionWorkspace,
			{ workspace: project.workspace, name: "Plan the beds", input: { model: null }, by },
			ctx,
		);
		return made.workspace;
	}, context);
	await page.open(`/at/w/${session}?from=pi.coding.app`);
	await page.browser.settled("[data-composer-attach]");
}

/** Attaches `name` from the folder, as a person picks it, and waits until it is in the message. */
async function attach(name: string): Promise<void> {
	const { browser } = page;
	const { root } = (await browser.call("DOM.getDocument")) as { root: { nodeId: number } };
	const { nodeId } = (await browser.call("DOM.querySelector", {
		nodeId: root.nodeId,
		selector: `${FIELD} input[type=file]`,
	})) as { nodeId: number };
	await browser.call("DOM.setFileInputFiles", { nodeId, files: [join(folder, name)] });
	await browser.wait(
		`[...document.querySelectorAll('${FIELD} [data-mention-type]')].some((chip) => chip.textContent.includes(${JSON.stringify(name)}))`,
	);
}

/** What lies in the chat's uploads under `name`, which has letters of its own before it. */
async function uploaded(name: string): Promise<Buffer> {
	const { home } = page.server;
	const path = (await readdir(home, { recursive: true })).find((each) => each.endsWith(`-${name}`));
	assert.ok(path, `${name} is in the uploads`);
	return readFile(join(home, path));
}

/** A green picture of 800 × 600. */
async function greenPhoto(): Promise<Buffer> {
	const address: string = await page.browser.evaluate(`(() => {
		const canvas = Object.assign(document.createElement("canvas"), { width: 800, height: 600 });
		const pen = canvas.getContext("2d");
		pen.fillStyle = "rgb(0 128 0)";
		pen.fillRect(0, 0, 800, 600);
		return canvas.toDataURL("image/png");
	})()`);
	return Buffer.from(address.split(",")[1] ?? "", "base64");
}

/** The size of `photo`, and how many of its pixels have the colour of the marks. */
function lookedAt(photo: Buffer): Promise<{ readonly width: number; readonly height: number; readonly pink: number }> {
	return page.browser.evaluate(`(async () => {
		const image = new Image();
		image.src = "data:image/jpeg;base64,${photo.toString("base64")}";
		await image.decode();
		const canvas = Object.assign(document.createElement("canvas"), { width: image.naturalWidth, height: image.naturalHeight });
		const pen = canvas.getContext("2d");
		pen.drawImage(image, 0, 0);
		const { data } = pen.getImageData(0, 0, canvas.width, canvas.height);
		let pink = 0;
		for (let at = 0; at < data.length; at += 4) if (data[at] > 180 && data[at + 1] < 70) pink++;
		return { width: canvas.width, height: canvas.height, pink };
	})()`);
}
