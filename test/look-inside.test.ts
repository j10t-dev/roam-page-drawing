// The code that runs in a widget is the code it was made from.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { it } from "node:test";
import { lookInsideModule } from "../scripts/build-look-inside.ts";

it("GIVEN look-inside.ts as it is now WHEN it is built THEN look-inside.generated.ts is the same", async () => {
	assert.equal(
		await readFile(new URL("../look-inside.generated.ts", import.meta.url), "utf8"),
		await lookInsideModule(),
		"run npm run build:look-inside",
	);
});
