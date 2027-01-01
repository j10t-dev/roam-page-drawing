// Notes that reached the agent while the server could not be told.
import assert from "node:assert/strict";
import { it } from "node:test";
import { WaitingNotes } from "../waiting-notes.ts";

it("GIVEN notes that couldn't be handed in WHEN it is tried again THEN they are handed in, once", async () => {
	const waiting = new WaitingNotes();
	const handedIn: number[][] = [];
	waiting.add("d1", [1, 2]);

	await assert.rejects(waiting.handIn("d1", () => Promise.reject(new Error("the line dropped"))));
	await waiting.handIn("d1", async (numbers) => handedIn.push(numbers));
	await waiting.handIn("d1", async (numbers) => handedIn.push(numbers));

	assert.deepEqual(handedIn, [[1, 2]]);
});
