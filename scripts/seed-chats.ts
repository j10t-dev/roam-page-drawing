// Makes the data of a Roam with a long chat, a short one and a widget in each, for `measure-pen.ts`, in the folder given.
// Usage: node … scripts/seed-chats.ts <folder> <turns>
import { cp, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { BACKGROUND_CONTEXT as context, idOf, ThingsList, until, uuidv7, withTicks } from "@earendil-works/pi-roam/v1";
import { WidgetKind } from "@earendil-works/pi-roam/v1/html-widgets";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { AgentConversation, AgentKind, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { ids, owner, TEST_MODEL_PROVIDER, testModelProvider, testServer } from "@earendil-works/pi-roam/v1/testing";

const [folder = "", turns = "300"] = process.argv.slice(2);
const ANSWER = `The release is ready. Three things changed since the last one:

- **Sidebar**: rows keep their order while a chat works, see \`your-move/sidebar.tsx:120\`.
- **Names**: two words or three, the ones you would use yourself.
- **Speed**: the list asks once, not for each row.

| Part | Before | After |
| --- | --- | --- |
| List | 320 ms | 40 ms |
| Chat | 810 ms | 95 ms |

\`\`\`ts
const rows = await held.rows.first({ limit: 50 });
for (const row of rows) paint(row, { at: performance.now() });
\`\`\`

What is left: the picture on a phone, and a look at it in the real Roam once it is live. I asked about the first one in Your move.`;
const WIDGET = `<!doctype html><style>body{font:15px sans-serif;margin:24px;background:#101418;color:#dde}li{padding:10px;border-bottom:1px solid #345}button{padding:8px 14px}</style><h1>Build tracker</h1><button>Add a step</button><ol>${Array.from({ length: 200 }, (_, at) => `<li><b>Step ${at + 1}</b> Measure, mend, measure again</li>`).join("")}</ol>`;

const server = await testServer({ plugins: [TEST_MODEL_PROVIDER], idleMs: 60_000 }, context);
const as = await owner(server, context);
const made = await server.host.root(async (ctx) => {
	const things = await ctx.get(Things, {});
	return { pi: await things.pi({}, ctx) };
}, context);
const provider = await testModelProvider(server, { workspace: made.pi, by: as, script: [ANSWER] }, context);
const model = { provider, model: ids.model("faux-1"), thinking: "off" } as const;
const chat = async (name: string, count: number): Promise<{ session: string; widget: string }> => {
	const at = await server.host.root(async (ctx) => {
		const things = await ctx.get(Things, {});
		const by = { kind: "person", person: as.person } as const;
		const session = await makeWorkspace(
			things,
			SessionWorkspace,
			{ workspace: made.pi, name, input: { model }, by },
			ctx,
		);
		const widget = await things.make(
			{ workspace: session.workspace, kind: WidgetKind.name, name: `Tracker ${name}`, input: { html: WIDGET }, by },
			ctx,
		);
		return { session: session.workspace, widget: widget.thing };
	}, context);
	const client = await server.client(as, context);
	await client.root(async (ctx) => {
		const list = await ctx.get(ThingsList, { workspace: at.session, kind: AgentKind.name, from: "" });
		const { rows } = await until(list.list, ({ rows }) => rows.length > 0, ctx);
		const agent = await ctx.get(AgentKind.contract, { workspace: at.session, thing: idOf(AgentKind, rows[0]!)! });
		const main = (await until(agent.main, (key) => key !== null, ctx))!;
		const conversation = await ctx.get(AgentConversation, { session: at.session as never, conversation: main });
		const view = withTicks(conversation, "read")!.view;
		for (let turn = 1; turn <= count; turn++) {
			const text = `Turn ${turn} of ${name}: what is left before this can go live, and did you look at it on the phone?`;
			await withTicks(conversation, "send")!.submit(
				{ parts: [text], whenBusy: "followUp", requestId: uuidv7() },
				ctx,
			);
			if (turn % 10 === 0 || turn === count)
				await until(
					view,
					(now) => {
						const seen = JSON.stringify(now ?? "");
						return (
							seen.lastIndexOf("the first one in Your move") > seen.lastIndexOf(`Turn ${turn} of`) &&
							seen.includes(`Turn ${turn} of`)
						);
					},
					ctx,
				);
			if (turn % 50 === 0) console.log(name, turn, Math.round(process.uptime()), "s");
		}
	}, context);
	return at;
};
const short = await chat("Short", 2);
const long = await chat("Long", Number(turns));
await server.stop(context);
await rm(folder, { recursive: true, force: true });
await cp(server.dataDir, join(folder, "data"), { recursive: true });
await writeFile(join(folder, "chats.json"), JSON.stringify({ short, long, person: as }));
console.log("seeded", folder, JSON.stringify({ short, long }));
process.exit(0);
