// A Firefox without a window, driven over WebDriver BiDi: enough to open a page, press in it and run code there.

import { type ChildProcess, spawn } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";

/** A profile that fetches nothing by itself. */
const PREFS = {
	"browser.shell.checkDefaultBrowser": false,
	"browser.startup.homepage_override.mstone": "ignore",
	"datareporting.policy.dataSubmissionEnabled": false,
	"toolkit.telemetry.enabled": false,
	"app.normandy.enabled": false,
	"app.update.enabled": false,
	"extensions.getAddons.cache.enabled": false,
	"network.captive-portal-service.enabled": false,
	"network.connectivity-service.enabled": false,
	"services.settings.server": "data:,none",
	"browser.safebrowsing.update.enabled": false,
	// Exact times, as a page in the person's own Firefox has them to a millisecond.
	"privacy.reduceTimerPrecision": false,
};

export class Firefox {
	readonly #child: ChildProcess;
	readonly #profile: string;
	readonly #socket: WebSocket;
	readonly #waiting = new Map<number, { resolve: (result: never) => void; reject: (error: Error) => void }>();
	readonly #tab: string;
	#last = 0;
	/** What pages said on their console as errors. */
	readonly errors: string[] = [];

	private constructor(child: ChildProcess, profile: string, socket: WebSocket) {
		this.#child = child;
		this.#profile = profile;
		this.#socket = socket;
		this.#tab = "";
		socket.addEventListener("message", ({ data }) => {
			const message = JSON.parse(String(data));
			if (message.method === "log.entryAdded" && message.params.level === "error")
				this.errors.push(message.params.text);
			const waits = this.#waiting.get(message.id);
			if (waits === undefined) return;
			this.#waiting.delete(message.id);
			if (message.type === "error") waits.reject(new Error(`${message.error}: ${message.message}`));
			else waits.resolve(message.result as never);
		});
	}

	static async start(size: {
		readonly width: number;
		readonly height: number;
		readonly scale?: number;
	}): Promise<Firefox> {
		const profile = await mkdtemp(join(tmpdir(), "pen-firefox-"));
		await writeFile(
			join(profile, "user.js"),
			Object.entries(PREFS)
				.map(([name, value]) => `user_pref(${JSON.stringify(name)}, ${JSON.stringify(value)});\n`)
				.join(""),
		);
		const child = spawn(
			process.env.FIREFOX_BIN ?? "firefox-esr",
			["--headless", "--no-remote", "--profile", profile, "--remote-debugging-port", "0", "about:blank"],
			{
				stdio: ["ignore", "ignore", "pipe"],
				env: { ...process.env, MOZ_HEADLESS: "1", DISPLAY: "", WAYLAND_DISPLAY: "" },
			},
		);
		const address = await new Promise<string>((resolve, reject) => {
			child.once("error", reject);
			child.once("exit", () => reject(new Error("Firefox ended before it listened.")));
			if (child.stderr === null) return;
			createInterface({ input: child.stderr }).on("line", (line) => {
				const found = /WebDriver BiDi listening on (ws:\S+)/.exec(line)?.[1];
				if (found !== undefined) resolve(found);
			});
		});
		const socket = new WebSocket(`${address}/session`);
		await new Promise((resolve, reject) => {
			socket.addEventListener("open", resolve);
			socket.addEventListener("error", () => reject(new Error("Firefox took no connection.")));
		});
		const made = new Firefox(child, profile, socket);
		await made.call("session.new", { capabilities: {} });
		await made.call("session.subscribe", { events: ["log.entryAdded"] });
		const { contexts } = await made.call<{ contexts: { context: string }[] }>("browsingContext.getTree", {});
		Object.assign(made, {});
		made.#setTab(contexts[0]?.context ?? "");
		await made.call("browsingContext.setViewport", {
			context: made.tab,
			viewport: { width: size.width, height: size.height },
			devicePixelRatio: size.scale ?? 1,
		});
		return made;
	}

	tab = "";
	#setTab(tab: string): void {
		this.tab = tab;
	}

	call<T>(method: string, params: object): Promise<T> {
		const id = ++this.#last;
		return new Promise((resolve, reject) => {
			this.#waiting.set(id, { resolve: resolve as never, reject });
			this.#socket.send(JSON.stringify({ id, method, params }));
		});
	}

	open(url: string): Promise<unknown> {
		return this.call("browsingContext.navigate", { context: this.tab, url, wait: "complete" });
	}

	/** Runs `code`, an expression, in the page and answers its value; waits for a promise. */
	async run<T>(code: string): Promise<T> {
		const { type, result, exceptionDetails } = await this.call<{
			type: string;
			result?: { value?: string };
			exceptionDetails?: { text: string };
		}>("script.evaluate", {
			expression: `(async () => JSON.stringify(await (${code})) ?? "null")()`,
			target: { context: this.tab },
			awaitPromise: true,
		});
		if (type === "exception") throw new Error(exceptionDetails?.text);
		return JSON.parse(result?.value ?? "null") as T;
	}

	/** Waits until `code` holds in the page. */
	async until(code: string, longestMs = 20_000): Promise<void> {
		const held = await this.run<boolean>(`new Promise((done) => {
			const since = performance.now();
			const look = () => { try { if (${code}) return done(true); } catch {} performance.now() - since > ${longestMs} ? done(false) : setTimeout(look, 20); };
			look();
		})`);
		if (!held) throw new Error(`Not so within ${longestMs} ms: ${code}`);
	}

	/** Moves the mouse along `spots`, pressed down from the first to the last if `pressed`. */
	async mouse(spots: readonly (readonly [number, number])[], pressed: boolean, stepMs = 16): Promise<void> {
		const moves = spots.map(([x, y], at) => ({
			type: "pointerMove",
			x: Math.round(x),
			y: Math.round(y),
			duration: at === 0 ? 0 : stepMs,
		}));
		const actions = pressed
			? [moves[0], { type: "pointerDown", button: 0 }, ...moves.slice(1), { type: "pointerUp", button: 0 }]
			: moves;
		await this.call("input.performActions", {
			context: this.tab,
			actions: [{ type: "pointer", id: "mouse", parameters: { pointerType: "mouse" }, actions }],
		});
	}

	/** Turns the wheel by `down` pixels with the mouse at `spot`. */
	async wheel([x, y]: readonly [number, number], down: number): Promise<void> {
		await this.call("input.performActions", {
			context: this.tab,
			actions: [{ type: "wheel", id: "wheel", actions: [{ type: "scroll", x, y, deltaX: 0, deltaY: down }] }],
		});
	}

	async picture(): Promise<Buffer> {
		const { data } = await this.call<{ data: string }>("browsingContext.captureScreenshot", { context: this.tab });
		return Buffer.from(data, "base64");
	}

	async end(): Promise<void> {
		this.#socket.close();
		const gone = new Promise((resolve) => this.#child.once("exit", resolve));
		this.#child.kill();
		await gone;
		await rm(this.#profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
	}
}
