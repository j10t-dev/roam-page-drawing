// The notes in a session's process: what its agent reads where the message names them, and the tool that ticks one off.

import { agentTool, contribute, defineFacet, obj, type SessionId } from "@earendil-works/pi-roam/v1";
import { chord, WorkerRuntime } from "@earendil-works/pi-roam/v1/worker";
import { answered, defineTool, switchedTools, switchesTools } from "@earendil-works/pi-roam/v1/worker/harness";
import { mentionExpander } from "@earendil-works/pi-roam/v1/worker/mentions";
import { Did, DrawingId, NOTES_SWITCHES, NoteNumber, NotesMention, NotesToolsKind, Ticks } from "./contract.ts";
import { pictureForAgent } from "./picture-for-agent.ts";
import { drawingPlugin } from "./plugin.ts";
import { WaitingNotes } from "./waiting-notes.ts";

const DONE = agentTool(NotesToolsKind.name, "done");

export default defineFacet((host, self) => {
	switchesTools(self, NotesToolsKind, {
		description: "Notes a person drew on a page: tick off the ones you have done and checked.",
		names: NOTES_SWITCHES,
		seed: "Notes on the page",
	});
	contribute(host, drawingPlugin.id("agent"), (part) => {
		const { session, host: ofSession } = part.registry(WorkerRuntime).value;
		const waiting = new WaitingNotes();
		switchedTools(part, NotesToolsKind, [doneTool(session, waiting)]);
		mentionExpander(part, NotesMention, {
			ids: ({ drawing }) => [["drawing", drawing]],
			available: () => ({ kind: "readable" }),
			expand: async ({ drawing, notes, picture }, at, _budget, ctx) => {
				const ticks = await ctx.get(Ticks, { session, drawing });
				waiting.add(
					drawing,
					notes.map(({ number }) => number),
				);
				// The message goes on without the server: they are handed in again before the first tick.
				await waiting.handIn(drawing, (numbers) => ticks.sent({ numbers }, ctx)).catch(() => {});
				const text = [
					"The numbered notes of this message:",
					...notes.map(({ number, words }) => `${number}. ${words}`),
					"The person sees in the message which are done. If you have " +
						`tools.${DONE}, tick each off with it once you have done and checked it: ({ drawing: "${drawing}", number, did }). ` +
						"One ticked off before stays so until you give it a new line. Without that tool, say in your answer which are done.",
				].join("\n");
				// Without it the agent still has the picture's path, in the message's mention of the file.
				const seen =
					picture === undefined
						? undefined
						: await pictureForAgent(picture, at, ofSession, ctx).catch(() => undefined);
				const shown =
					seen === undefined
						? []
						: [{ type: "text" as const, text: "The picture attached to this message:" }, seen];
				return { kind: "expanded", attributes: [], content: [{ type: "text", text }, ...shown] };
			},
		});
	});
});

/** j10t__page_drawing__tools__done: ticks one note off in the message the person sent. */
function doneTool(session: SessionId, waiting: WaitingNotes) {
	return defineTool({
		name: DONE,
		description:
			"Ticks off one numbered note of a drawing a person sent to this session: they see it done in their message, with " +
			"your line. Only after you did it and checked that it works, never for what you plan, guess or hand on; leave the " +
			"others open and say why in your answer. `drawing` is the id in the message's mention of the notes, `number` the " +
			"note's. `did` is one short line for the person: what is different now. Called again, it replaces the line. " +
			"Answers `{}`.",
		parameters: obj({ drawing: DrawingId, number: NoteNumber, did: Did }),
		structuredOutputSchema: obj({}),
		replay: "safe",
		execute: async ({ drawing, number, did }, _api, context) => {
			await chord(async (ctx) => {
				const ticks = await ctx.get(Ticks, { session, drawing });
				await waiting.handIn(drawing, (numbers) => ticks.sent({ numbers }, ctx));
				await ticks.done({ number, did }, ctx);
			}, context);
			return answered({});
		},
	});
}
