// Measures in a real Firefox how long the pen takes: from the press on its button to where a person can draw, and from
// Send to the page being free again. Each version of the plugin gets a server of its own on the same chats.
// Usage: node … scripts/measure-pen.ts <seeded folder> <runs> <scenes> <name>=<plugin folder> …
import { cp, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { BACKGROUND_CONTEXT as context, SIGN_IN_STORAGE } from "@earendil-works/pi-roam/v1";
import { SignIns } from "@earendil-works/pi-roam/v1/server/sign-in";
import { owner, TEST_MODEL_PROVIDER, testServer } from "@earendil-works/pi-roam/v1/testing";
import { Firefox } from "./firefox.ts";

const [seeded = "", runs = "10", scenes = "long+widget,short", ...versions] = process.argv.slice(2);
const SIZE = { width: 2560, height: 1280 };
const BUTTON = "[data-page-drawing-button]";
const LAYER = "[data-page-drawing]";

/** In the page: notes when the button was pressed, each frame after it, and when the page was drawn on the stage. */
const WATCH = `(() => {
	if (window.pen) return true;
	const pen = window.pen = { };
	const began = () => { pen.frames = []; pen.press = performance.now(); pen.stage = pen.shown = pen.gone = pen.send = undefined; performance.clearMarks(); performance.clearResourceTimings(); };
	addEventListener("click", (event) => {
		if (event.target.closest?.("${BUTTON}")) began();
		if (event.target.closest?.("[data-page-drawing-send]")) { pen.send = performance.now(); pen.frames = []; }
	}, true);
	const draw = CanvasRenderingContext2D.prototype.drawImage;
	CanvasRenderingContext2D.prototype.drawImage = function (...args) {
		if (pen.stage === undefined && this.canvas.matches("${LAYER} canvas[aria-label*='held still']") && args[0]?.width > 1) pen.stage = performance.now();
		return draw.apply(this, args);
	};
	// Lets the copy of the page be looked at before its picture takes its place.
	const decode = Image.prototype.decode;
	Image.prototype.decode = async function () { while (pen.keepsCopy) await new Promise((later) => setTimeout(later, 20)); return decode.call(this); };
	const channel = new MessageChannel();
	// A frame counts once it is over: what runs after it in the same turn is the drawing of it.
	channel.port1.onmessage = () => {
		const now = performance.now();
		pen.frames?.push(now);
		const layer = document.querySelector("${LAYER}");
		if (pen.press !== undefined && pen.shown === undefined && layer?.checkVisibility() && (pen.stage !== undefined || layer.querySelector("[data-page-drawing-copy]") !== null)) pen.shown = now;
		if (pen.send !== undefined && pen.gone === undefined && layer?.checkVisibility() !== true) pen.gone = now;
	};
	const frame = () => { channel.port2.postMessage(0); requestAnimationFrame(frame); };
	frame();
	return true;
})()`;
const gap = (from: string, to: string): string =>
	`[${from}, ...pen.frames.filter((at) => at > ${from} && at <= ${to})].reduce(([most, before], at) => [Math.max(most, at - before), at], [0, ${from}])[0]`;

/** How long the same small piece of work takes in the page now: it tells how busy the machine is. About 10 ms on a free one. */
const YARDSTICK = `(() => { const from = performance.now(); let sum = 0; for (let at = 0; at < 1e7; at++) sum = (sum + at * 7) % 1000003; return performance.now() - from + sum * 0; })()`;

type Chats = Record<"short" | "long", { readonly session: string; readonly widget: string }>;
const chats = JSON.parse(await readFile(join(seeded, "chats.json"), "utf8")) as Chats;
const results: Record<string, Record<string, number[]>> = {};
const noted = (what: string, values: Record<string, number>): void => {
	const all = results[what] ?? {};
	results[what] = all;
	for (const [name, value] of Object.entries(values)) all[name] = [...(all[name] ?? []), value];
};
const shots = process.env.PEN_SHOTS;
/** Other plugins to run beside it: their styles are in the picture too. */
const beside = process.env.PEN_BESIDE?.split(" ") ?? [];

const temporary = await mkdtemp(join(tmpdir(), "pen-"));
const opened = await Promise.all(
	versions.map(async (version) => {
		const [name = "", folder = ""] = version.split("=");
		const plugin = join(temporary, `plugin-${name}`);
		for (const file of await readdir(folder))
			if (/\.(ts|tsx|css|json)$/.test(file) && file !== "package-lock.json")
				await cp(join(folder, file), join(plugin, file));
		const dataDir = join(temporary, `data-${name}`);
		await cp(join(seeded, "data"), dataDir, { recursive: true });
		const server = await testServer(
			{ plugins: [plugin, TEST_MODEL_PROVIDER, ...beside], dataDir, idleMs: 600_000 },
			context,
		);
		const { person, name: called } = await owner(server, context);
		const { token } = await server.host.root(
			async (ctx) =>
				(await ctx.get(SignIns, {})).issue(
					{ person, name: called, provider: "test", subject: person, label: "measuring", kind: "browser" },
					ctx,
				),
			context,
		);
		return { name, server, token, origin: `http://127.0.0.1:${server.port}` };
	}),
);
/** Opens the chat's widget beside it, as a person does. */
async function openBeside(firefox: Firefox): Promise<void> {
	for (const find of [
		`document.querySelector("[data-coding-add]")`,
		`[...document.querySelectorAll("[role=menuitem], [role=option]")].find((row) => row.textContent.includes("Tracker"))`,
	]) {
		await firefox.until(`${find} != null`);
		await new Promise((later) => setTimeout(later, 400));
		const at = await firefox.run<[number, number]>(
			`(() => { const { left, top, width, height } = ${find}.getBoundingClientRect(); return [left + width / 2, top + height / 2]; })()`,
		);
		await firefox.mouse([at, at], true);
	}
}
const middle = (values: readonly number[]): number =>
	[...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? Number.NaN;

try {
	for (const scene of scenes.split(",")) {
		const [which = "long", ...extras] = scene.split("+");
		const { session } = chats[which as keyof Chats];
		for (const { name, token, origin } of opened) {
			const firefox = await Firefox.start(SIZE);
			try {
				await firefox.open(`${origin}/_pi-roam/signed-in`);
				await firefox.run(
					`localStorage.setItem(${JSON.stringify(SIGN_IN_STORAGE)}, ${JSON.stringify(token)}) ?? true`,
				);
				await firefox.open(`${origin}/at/w/${session}?from=pi.coding.app`);
				await firefox.until(
					`document.querySelector("${BUTTON}") !== null && document.body.innerText.includes("the first one in Your move")`,
				);
				if (extras.includes("widget")) await openBeside(firefox);
				if (extras.includes("widget"))
					await firefox.until(`document.querySelector("iframe[data-html-widgets-frame]") !== null`);
				if (process.env.PEN_LOOK !== undefined)
					throw new Error(JSON.stringify(await firefox.run(process.env.PEN_LOOK)));
				if (extras.includes("read"))
					// As after reading back a while: earlier messages are in the page too.
					for (let turn = 0; turn < 60; turn++) {
						await firefox.wheel([900, 600], -3000);
						await new Promise((later) => setTimeout(later, 150));
					}
				await new Promise((later) => setTimeout(later, 2500));
				await firefox.run(WATCH);
				console.log(
					scene,
					name,
					"elements:",
					await firefox.run(`document.querySelectorAll("*").length`),
					"characters:",
					await firefox.run(`document.body.textContent.length`),
				);
				const spot = await firefox.run<[number, number]>(
					`(() => { const { left, top, width, height } = document.querySelector("${BUTTON}").getBoundingClientRect(); return [left + width / 2, top + height / 2]; })()`,
				);
				for (let run = 0; run < Number(runs) + 1; run++) {
					const looksAtCopy = shots !== undefined && process.env.PEN_COPY !== undefined && run === 0;
					if (looksAtCopy) await firefox.run(`(pen.keepsCopy = true) && true`);
					// The hand comes from the middle of the page, as a person's does, and stays there a moment before it presses.
					await firefox.mouse(
						[
							[1200, 700],
							[1800, 300],
							[spot[0] - 30, spot[1]],
							[spot[0], spot[1]],
						],
						false,
						60,
					);
					await firefox.mouse([spot, spot], true, 60);
					await firefox.until(`pen.shown !== undefined`);
					if (looksAtCopy) {
						await new Promise((later) => setTimeout(later, 1500));
						await writeFile(join(shots, `${name}-${scene}-copy.png`), await firefox.picture());
						await firefox.run(`(pen.keepsCopy = false) ?? true`);
						await firefox.until(`pen.stage !== undefined`);
						await new Promise((later) => setTimeout(later, 500));
						await writeFile(join(shots, `${name}-${scene}-picture.png`), await firefox.picture());
					}
					await firefox.until(`pen.stage !== undefined`);
					await new Promise((later) => setTimeout(later, 300));
					const values = await firefox.run<Record<string, number>>(`({
						yardstick: ${YARDSTICK}, ready: pen.shown - pen.press, pictured: pen.stage - pen.press, "longest stop after": ${gap("pen.shown", "pen.stage + 200")}, "longest stop": ${gap("pen.press", "pen.shown")},
						...Object.fromEntries(performance.getEntriesByType("mark").filter(({ name }) => name.startsWith("pen:")).map(({ name, startTime }) => [name, startTime - pen.press])),
						requests: performance.getEntriesByType("resource").length,
					})`);
					const canvas = await firefox.run<[number, number, number, number]>(
						`(() => { const { left, top, width, height } = document.querySelector("${LAYER} canvas[aria-label*='held still']").getBoundingClientRect(); return [left, top, width, height]; })()`,
					);
					const on = (x: number, y: number): [number, number] => [
						canvas[0] + x * canvas[2],
						canvas[1] + y * canvas[3],
					];
					await firefox.mouse([on(0.3, 0.3), on(0.35, 0.35), on(0.4, 0.4), on(0.5, 0.5)], true);
					await firefox.until(`document.querySelector("${LAYER} ul li") !== null`);
					if (shots !== undefined && run === 1)
						await writeFile(join(shots, `${name}-${scene}.png`), await firefox.picture());
					// Each run is the same work, so the first, with nothing read yet, is told apart.
					noted(`${scene} ${name} ${run === 0 ? "first" : "again"}`, values);
					await firefox.until(`!document.querySelector("[data-page-drawing-send]")?.disabled`);
					await firefox.run(`document.querySelector("[data-page-drawing-send]").click() ?? true`);
					await firefox.until(`pen.gone !== undefined`);
					noted(
						`${scene} ${name} ${run === 0 ? "first" : "again"}`,
						await firefox.run(
							`({ "sent after": pen.gone - pen.send, "longest stop sending": ${gap("pen.send", "pen.gone")} })`,
						),
					);
					await new Promise((later) => setTimeout(later, 1200));
				}
				if (firefox.errors.length > 0) console.log("errors:", [...new Set(firefox.errors)].slice(0, 5));
			} catch (error) {
				console.log(
					"at:",
					await firefox.run("[location.href, document.body.innerText.slice(0, 1500)]"),
					firefox.errors.slice(0, 5),
				);
				await writeFile("/tmp/pen-failed.png", await firefox.picture());
				throw error;
			} finally {
				await firefox.end();
			}
			for (const when of ["first", "again"]) {
				const all = results[`${scene} ${name} ${when}`] ?? {};
				console.log(`\n${scene} · ${name} · ${when}`);
				for (const [what, values] of Object.entries(all))
					console.log(
						`  ${what.padEnd(24)} middle ${middle(values).toFixed(0).padStart(6)}   worst ${Math.max(...values)
							.toFixed(0)
							.padStart(6)}   best ${Math.min(...values)
							.toFixed(0)
							.padStart(6)}   of ${values.length}`,
					);
			}
		}
	}
	if (process.env.PEN_JSON !== undefined) await writeFile(process.env.PEN_JSON, JSON.stringify(results));
} finally {
	for (const { server } of opened) await server.close(context);
	await rm(temporary, { recursive: true, force: true });
}
process.exit(0);
