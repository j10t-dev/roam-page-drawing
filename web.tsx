// The page's part: the button on every page, the same as a command, and the texts.

import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { command, pageHold } from "@earendil-works/pi-roam/v1/web";
import { DrawButton, DrawCommand } from "./draw-button.tsx";
import { messages } from "./messages.ts";

export default defineFacet((_host, self) => {
	self.contribute(Translations, messages.translations);
	command(self, DrawCommand);
	pageHold(self, DrawButton);
});
