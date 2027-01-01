// The one thing the page asks the server for: the sessions a drawing can go to.

import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { drawingPlugin } from "./plugin.ts";

/** Every session the person may open, the one touched last first. */
export const Sessions = drawingPlugin.selection("sessions", {
	kinds: [SessionWorkspace],
	depth: "everything",
	sort: [{ by: "touchedAt", dir: "desc" }],
});
