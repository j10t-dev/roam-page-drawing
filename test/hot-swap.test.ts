// An applied new version leaves nothing of the old one alive, with its button in the title bar of every page.
import assert from "node:assert/strict";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { hotSwapProbe } from "@earendil-works/pi-roam/v1/testing";

const ROOT = fileURLToPath(new URL("../", import.meta.url));

it(
	"GIVEN an open session WHEN the plugin is applied again and again THEN nothing of its old code stays",
	{ timeout: 900_000 },
	async () => {
		const report = await hotSwapProbe(
			{
				lane: "together",
				plugins: [ROOT],
				targets: async (_server, { pi, project, session }) => [{ path: `/w/${pi}/${project}/${session}` }],
			},
			context,
		);

		assert.deepEqual([...report.retained, ...report.applyFailures], [], report.text);
	},
);
