// Waiting for what comes into a drawing one by one.
import assert from "node:assert/strict";
import { it } from "node:test";
import { untilQuiet } from "../page-picture.ts";

it("GIVEN pictures that come in late, one after another WHEN it is waited for THEN it goes on only once all are there", async () => {
	const started = performance.now();
	const arrivals = [40, 90, 170];
	const arrived = (): number => arrivals.filter((at) => performance.now() - started >= at).length;

	await untilQuiet(() => new Uint32Array([arrived()]), { quietMs: 120, longestMs: 5000 });

	assert.equal(arrived(), 3);
});

it("GIVEN a drawing that never stands still WHEN it is waited for THEN it goes on after the longest wait", async () => {
	let look = 0;
	const started = performance.now();

	await untilQuiet(() => new Uint32Array([look++]), { quietMs: 120, longestMs: 300 });

	assert.ok(performance.now() - started < 1000);
});
