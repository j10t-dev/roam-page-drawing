// Pi Roam's mention of a file, by its documented name: how an attached picture travels in a message.

import { obj, type Static } from "@earendil-works/pi-roam/v1";
import { MachineId } from "@earendil-works/pi-roam/v1/environments";
import { FilePath } from "@earendil-works/pi-roam/v1/files";
import { defineMentionType } from "@earendil-works/pi-roam/v1/mentions";

/** A file by its machine and its full path there. */
export const FileOnMachine = obj({ machine: MachineId, path: FilePath });
export type FileOnMachine = Static<typeof FileOnMachine>;

export const FileMention = defineMentionType("pi.files.file", FileOnMachine);
