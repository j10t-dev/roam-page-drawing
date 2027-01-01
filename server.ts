// The server's part: the list of sessions a drawing can go to. Nothing of a drawing is kept here.

// roam-test: keeps no state (it only lists sessions)

import { defineFacet } from "@earendil-works/pi-roam/v1";
import { serveSelections } from "@earendil-works/pi-roam/v1/server";
import { Sessions } from "./contract.ts";

export default defineFacet((host) => {
	serveSelections(host, [Sessions]);
});
