// The page's part: the button on every page, the same as a command, the notes in a sent message, what draws on
// photos in one being written, and the texts.

import { collectedByKey, defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { CheckRow, command, DrawIcon, pageHold } from "@earendil-works/pi-roam/v1/web";
import { switchesPage } from "@earendil-works/pi-roam/v1/web/harness";
import { mentionType } from "@earendil-works/pi-roam/v1/web/mentions";
import { composerPart } from "@earendil-works/pi-roam/v1/web/transcript";
import { NOTES_SWITCHES, NotesMention, NotesToolsKind } from "./contract.ts";
import { CanvasReaders } from "./contract.web.ts";
import { DrawButton, DrawCommand } from "./draw-button.tsx";
import { messages } from "./messages.ts";
import { NotesChip } from "./notes-chip.tsx";
import { PhotosInMessage } from "./photos-in-message.tsx";
import { drawingPlugin } from "./plugin.ts";

export default defineFacet((host, self) => {
	self.contribute(Translations, messages.translations);
	host.serve(CanvasReaders, { compose: (table, { report }) => collectedByKey(table, ({ reader }) => reader, report) });
	command(self, DrawCommand);
	pageHold(self, DrawButton);
	mentionType(self, NotesMention, { title: messages.message("notesTitle"), icon: DrawIcon, chip: NotesChip });
	switchesPage(self, NotesToolsKind, {
		makeRow: CheckRow,
		title: messages.message("toolsTitle"),
		icon: DrawIcon,
		switches: NOTES_SWITCHES,
		note: messages.message("toolsNote"),
		hiddenLine: messages.message("toolsHidden"),
		labels: { done: { label: messages.message("toolDone") } },
	});
	composerPart(self, { slot: "controls", part: drawingPlugin.id("photos"), component: PhotosInMessage });
});
