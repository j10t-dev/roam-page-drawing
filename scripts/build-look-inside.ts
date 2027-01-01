// Writes `look-inside.generated.ts`: `look-inside.ts` and what it needs as one text, which Roam runs in an open widget.
// Usage: npm run build:look-inside

import { writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const ROOT = fileURLToPath(new URL("../", import.meta.url));

/** `look-inside.generated.ts` as `look-inside.ts` is now. */
export async function lookInsideModule(): Promise<string> {
	const { outputFiles } = await build({
		entryPoints: [`${ROOT}look-inside.ts`],
		bundle: true,
		minify: true,
		format: "iife",
		globalName: "drawing",
		target: "es2022",
		write: false,
	});
	const code = outputFiles[0]?.text.trim() ?? "";
	return `// Written by scripts/build-look-inside.ts from look-inside.ts: do not edit.
// biome-ignore-all lint: made from code that is checked where it is written.
// biome-ignore-all format: one line, as it was made.

/** What runs in a widget: it leaves \`drawing.lookInside\`. */
export const LOOK_INSIDE: string = ${JSON.stringify(code)};
`;
}

if (process.argv[1] === fileURLToPath(import.meta.url))
	await writeFile(`${ROOT}look-inside.generated.ts`, await lookInsideModule());
