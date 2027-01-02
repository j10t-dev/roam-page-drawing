// The picture of a drawing on another machine than Roam's, which Roam 1.12 can't read where a message names it.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { type Context, BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import type { MachineId } from "@earendil-works/pi-roam/v1/environments";
import { chord, type ExecutionEnv, type WorkerRuntime } from "@earendil-works/pi-roam/v1/worker";
import { pictureForAgent } from "../picture-for-agent.ts";

const LAPTOP = "01a2cf7f-0000-7000-8000-000000000001" as MachineId;
const PICTURE = { machine: LAPTOP, path: "/home/ann/uploads/drawing on the page.png" };
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);
// What a call of the session's process carries; nothing here asks it for more than to run.
const host = { root: (run: (ctx: unknown) => unknown) => run({}) } as unknown as WorkerRuntime["host"];

/** A machine with the one file `bytes`, or without it. */
const machine = (bytes: Uint8Array | undefined, size = bytes?.length ?? 0) =>
	({
		openBinaryReader: async (path: string) => {
			if (bytes === undefined || path !== PICTURE.path) return { ok: false, error: { code: "not_found" } };
			return {
				ok: true,
				value: {
					info: async () => ({ ok: true, value: { size } }),
					read: async () => ({ ok: true, value: bytes }),
					close: async () => {},
				},
			};
		},
	}) as unknown as ExecutionEnv;

/** Roam 1.12's way to a machine: none for a call that doesn't say which process it is from. */
const broken = (env: ExecutionEnv) => ({
	envAt: async (_at: unknown, from: Context) => {
		try {
			return await chord(async () => env, from);
		} catch {
			return undefined;
		}
	},
});

describe("the picture of a drawing, for the agent", () => {
	it("GIVEN a Roam that can't read it where the message names it WHEN the notes are read THEN the picture comes with them", async () => {
		assert.deepEqual(await pictureForAgent(PICTURE, broken(machine(PNG)), host, context), {
			type: "image",
			data: PNG.toString("base64"),
			mimeType: "image/png",
		});
	});

	it("GIVEN a Roam that reads it itself WHEN the notes are read THEN it isn't there twice", async () => {
		const works = { envAt: async () => machine(PNG) };
		assert.equal(await pictureForAgent(PICTURE, works, host, context), undefined);
	});

	for (const [name, at] of [
		["a file that is gone", broken(machine(undefined))],
		["more than 20 MB", broken(machine(PNG, 21 * 1024 * 1024))],
		["a machine the agents may not work on", { envAt: async () => undefined }],
	] as const)
		it(`GIVEN ${name} WHEN the notes are read THEN they come without a picture`, async () => {
			assert.equal(await pictureForAgent(PICTURE, at, host, context), undefined);
		});
});
