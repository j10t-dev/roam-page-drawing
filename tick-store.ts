// The notes agents were sent and what they did about each, as the server keeps them until the session is removed.

import {
	and,
	arr,
	eq,
	type FacetHost,
	int,
	invalid,
	method,
	nul,
	obj,
	type PiRoamPrincipal,
	queries,
	query,
	SessionId,
	str,
} from "@earendil-works/pi-roam/v1";
import { Did, DrawingId, NoteNumber, NoteState } from "./contract.ts";
import { drawingPlugin } from "./plugin.ts";

const Drawing = { session: SessionId, drawing: DrawingId };

/** The notes as stored. It checks no caller: `Ticks` does. */
export const TickStore = drawingPlugin.local("tick-store", {
	version: 1,
	params: {},
	members: {
		notes: queries(NoteState, { of: obj(Drawing) }),
		sent: method(obj({ ...Drawing, numbers: arr(NoteNumber) }), nul()),
		done: method(obj({ ...Drawing, number: NoteNumber, did: Did }), nul()),
		forget: method(obj({ session: SessionId }), nul()),
	},
});

/** One row per note of a drawing that reached an agent. */
const NoteRows = drawingPlugin.table("notes", {
	version: 1,
	columns: { session: SessionId, drawing: str(), number: int(), did: str() },
	key: ["session", "drawing", "number"],
});

/** Serves the store on `host`. */
export function serveTickStore(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(TickStore, (_params, self) => {
		const notes = self.table(NoteRows);
		return {
			notes: self.queries(
				notes,
				{ map: ({ number, did }) => ({ number, did }), reads: ["number", "did"] },
				{
					of: ({ session, drawing }) =>
						query(NoteRows)
							.where((row) => and(eq(row.session, session), eq(row.drawing, drawing)))
							.orderBy((row) => row.number),
				},
			),
			sent: ({ session, drawing, numbers }, ctx) =>
				self.tx(async (tx) => {
					for (const number of numbers) {
						const known = await tx.get(notes, { session, drawing, number });
						if (known === undefined) tx.put(notes, { session, drawing, number, did: "" });
					}
					return null;
				}, ctx),
			done: ({ session, drawing, number, did }, ctx) =>
				self.tx(async (tx) => {
					if ((await tx.get(notes, { session, drawing, number })) === undefined)
						throw invalid("args", `No drawing ${drawing} with a note ${number} was sent to this session.`);
					tx.update(notes, { session, drawing, number }, { did });
					return null;
				}, ctx),
			forget: ({ session }, ctx) =>
				self.tx(async (tx) => {
					tx.deleteWhere(notes, (row) => eq(row.session, session));
					return null;
				}, ctx),
		};
	});
}
