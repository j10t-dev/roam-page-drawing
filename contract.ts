// What the page, the server and the agents share: the sessions a drawing can go to, the notes of one that was sent, and
// which of them an agent has ticked off.

import {
	arr,
	int,
	listOf,
	method,
	nul,
	obj,
	opt,
	Server,
	SessionId,
	type Static,
	str,
} from "@earendil-works/pi-roam/v1";
import { toolSwitches } from "@earendil-works/pi-roam/v1/harness";
import { defineMentionType } from "@earendil-works/pi-roam/v1/mentions";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { FileOnMachine } from "./file-mention.ts";
import { drawingPlugin } from "./plugin.ts";

/** Every session the person may open, the one touched last first. */
export const Sessions = drawingPlugin.selection("sessions", {
	kinds: [SessionWorkspace],
	depth: "everything",
	sort: [{ by: "touchedAt", dir: "desc" }],
});

/** The id a drawing was sent under. */
export const DrawingId = str({ min: 1, max: 100 });
/** A note's number, as the picture and the message have it. */
export const NoteNumber = int({ min: 1, max: 1000 });
/** What an agent did about a note, in one line. */
export const Did = str({ min: 1, max: 200, pattern: "^[^\\r\\n]*$" });

/** The notes of one drawing as its message lists them: each number and the person's words, or what the mark is on. */
export const SentNotes = obj({
	drawing: DrawingId,
	notes: arr(obj({ number: NoteNumber, words: str({ max: 600 }) }), { min: 1 }),
	/** The picture attached to the same message. */
	picture: opt(FileOnMachine),
});
export type SentNotes = Static<typeof SentNotes>;

/** The notes in the person's message: a mention, so that the message stays theirs and shows what is done. */
export const NotesMention = defineMentionType(drawingPlugin.id("notes"), SentNotes);

/** A note and what an agent did about it: open while `did` is `""`. */
export const NoteState = obj({ number: NoteNumber, did: str({ max: 200 }) });
export type NoteState = Static<typeof NoteState>;

/** Which notes of `drawing`, sent to `session`, are done. Seen by whoever is in the session, ticked by its agents. */
export const Ticks = drawingPlugin.remote("ticks", {
	version: 1,
	params: { session: SessionId, drawing: DrawingId },
	hostAddress: () => Server(),
	admission: obj({}),
	state: { notes: listOf(NoteState) },
	methods: {
		/** The session's agents got the drawing with these notes. Told again, it changes nothing. */
		sent: method(obj({ numbers: arr(NoteNumber) }), nul()),
		/** Ticks one off. Refused for a number the drawing doesn't have. */
		done: method(obj({ number: NoteNumber, did: Did }), nul()),
	},
});

export const NOTES_SWITCHES = ["done"] as const;
/** The agents' one tool, which a place can switch off. */
export const NotesToolsKind = drawingPlugin.thing("tools", toolSwitches(NOTES_SWITCHES, "Notes on the page"));
