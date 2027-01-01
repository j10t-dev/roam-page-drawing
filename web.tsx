// The page's part: the button on every page, the same as a command, the notes in a sent message, and the texts.

import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { CheckRow, command, DrawIcon, pageHold } from "@earendil-works/pi-roam/v1/web";
import { switchesPage } from "@earendil-works/pi-roam/v1/web/harness";
import { mentionType } from "@earendil-works/pi-roam/v1/web/mentions";
import { NOTES_SWITCHES, NotesMention, NotesToolsKind } from "./contract.ts";
import { DrawButton, DrawCommand } from "./draw-button.tsx";
import { messages } from "./messages.ts";
import { NotesChip } from "./notes-chip.tsx";

export default defineFacet((_host, self) => {
	self.contribute(Translations, messages.translations);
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
});
