// The agent's one tool, with a scripted model in a real session: what it ticks off, and what it is refused.
import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, type SessionId, sessionOf, until } from "@earendil-works/pi-roam/v1";
import {
	owner,
	type PagePerson,
	TEST_MODEL_PROVIDER,
	type TestHarness,
	type TestServer,
	testHarness,
	testServer,
} from "@earendil-works/pi-roam/v1/testing";
import { fauxAssistantMessage, fauxText, fauxToolCall } from "@earendil-works/pi-roam/v1/worker";
import { type NoteState, Ticks } from "../contract.ts";
import { TickStore } from "../tick-store.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));

describe("j10t__page_drawing__tools__done", () => {
	let server: TestServer;
	let agent: TestHarness;
	let session: SessionId;
	let person: PagePerson;
	before(async () => {
		server = await testServer({ plugins: [ROOT, TEST_MODEL_PROVIDER] }, context);
		agent = await testHarness(server, { plugins: [ROOT] }, context);
		session = sessionOf(agent.workspace);
		person = await owner(server, context);
	});
	after(async () => {
		try {
			await agent?.close(context);
		} finally {
			await server?.close(context);
		}
	});

	/** What the agent's tool answers when called with `args`. */
	const tick = async (args: object): Promise<string> => {
		const code = `return await tools.j10t__page_drawing__tools__done(${JSON.stringify(args)})`;
		agent.respond([
			fauxAssistantMessage([fauxToolCall("codemode", { code })], { stopReason: "toolUse" }),
			fauxAssistantMessage([fauxText("Done.")]),
		]);
		assert.equal((await agent.ask("Go on.", context)).status, "done");
		return agent.results().at(-1)?.text ?? "";
	};
	const send = (drawing: string, numbers: number[]): Promise<null> =>
		server.host.root(async (ctx) => (await ctx.get(TickStore, {})).sent({ session, drawing, numbers }, ctx), context);
	/** The notes as a person in the session sees them. */
	const notes = async (drawing: string): Promise<readonly NoteState[]> =>
		(await server.client(person, context)).root(async (ctx) => {
			const ticks = await ctx.get(Ticks, { session, drawing });
			return (await until(ticks.notes, ({ rows }) => rows.length > 0, ctx)).rows;
		}, context);

	it("GIVEN a drawing with two notes WHEN the agent ticks one off THEN it is done with the agent's line, and the other stays open", async () => {
		await send("d1", [1, 2]);

		await tick({ drawing: "d1", number: 2, did: "The bar is above the Pi symbol now." });
		// The same message arriving again, as after a lost connection, takes no tick away.
		await send("d1", [1, 2]);

		assert.deepEqual(await notes("d1"), [
			{ number: 1, did: "" },
			{ number: 2, did: "The bar is above the Pi symbol now." },
		]);
	});

	it("GIVEN a number the drawing doesn't have, or a drawing not sent here WHEN the agent ticks it off THEN it is told so", async () => {
		await send("d2", [1]);

		assert.match(await tick({ drawing: "d2", number: 3, did: "Did it." }), /No drawing d2 with a note 3/);
		assert.match(await tick({ drawing: "elsewhere", number: 1, did: "Did it." }), /No drawing elsewhere/);
		assert.deepEqual(await notes("d2"), [{ number: 1, did: "" }]);
	});
});
