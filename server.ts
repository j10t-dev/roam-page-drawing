// The server's part: the sessions a drawing can go to, and which of its notes the session's agents have ticked off.

import { type Admission, allow, defineFacet, deny, forbidden } from "@earendil-works/pi-roam/v1";
import { switchesValue } from "@earendil-works/pi-roam/v1/harness";
import { callerOfPrincipal, givesTo, serveSelections } from "@earendil-works/pi-roam/v1/server";
import { serveToolSwitches } from "@earendil-works/pi-roam/v1/server/harness";
import { SessionRemoved } from "@earendil-works/pi-roam/v1/server/sessions";
import { NOTES_SWITCHES, NotesToolsKind, Sessions, Ticks } from "./contract.ts";
import { drawingPlugin } from "./plugin.ts";
import { serveTickStore, TickStore } from "./tick-store.ts";

const Switches = drawingPlugin.thingValue(NotesToolsKind, "switches", switchesValue(NOTES_SWITCHES));

type Present = Admission<Record<string, never>>;
const PRESENT: Present = allow({});
const ABSENT: Present = deny("page-drawing: not in this session");

export default defineFacet((host, self) => {
	serveSelections(host, [Sessions]);
	serveToolSwitches(host, NotesToolsKind, NOTES_SWITCHES, Switches);
	serveTickStore(host);
	host.serve(
		Ticks,
		({ session, drawing }, principal, _admitted, self) => {
			const store = self.get(TickStore, {});
			/** Only the session's own agents say what reached them and what they did. */
			const checkIsAgent = (): void => {
				if (principal.kind !== "worker" || principal.session !== session)
					throw forbidden("page-drawing: only the session's agents tick notes off");
			};
			return {
				notes: self.list("notes", [[store.notes.of, { session, drawing }]]).value,
				sent: ({ numbers }, ctx) => {
					checkIsAgent();
					return store.sent({ session, drawing, numbers }, ctx);
				},
				done: ({ number, did }, ctx) => {
					checkIsAgent();
					return store.done({ session, drawing, number, did }, ctx);
				},
			};
		},
		{
			admit: ({ session }, principal, self) =>
				self.derive([givesTo(self, session, callerOfPrincipal(principal))], ([given]) =>
					Object.hasOwn(given, session) ? PRESENT : ABSENT,
				),
		},
	);
	self.contribute(SessionRemoved, async (session, ctx) => {
		await (await ctx.get(TickStore, {})).forget({ session }, ctx);
	});
});
