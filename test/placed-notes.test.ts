// Where the notes on the picture go, so that none covers another or another mark's number.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { type Mark, sentArea } from "../drawing.ts";
import { noteSpot, numberSpot, placedNotes } from "../marks.ts";
import type { Area } from "../part.ts";

const PAGE = { width: 1000, height: 800 };
const widthOf = (text: string): number => text.length * 8;
const LONG = "This line of the list is too long and should wrap onto a second one, as the others do";

const box = (left: number, top: number, text: string): Mark => ({
	kind: "box",
	from: { x: left, y: top },
	to: { x: left + 60, y: top + 16 },
	text,
});

const isOn = (one: Area, other: Area): boolean =>
	one.left < other.left + other.width &&
	other.left < one.left + one.width &&
	one.top < other.top + other.height &&
	other.top < one.top + one.height;

/** What each note lies on that it shouldn't: other notes and other marks' numbers. */
function covered(marks: readonly Mark[], page = PAGE): string[] {
	const notes = placedNotes(marks, page, widthOf);
	return notes.flatMap((note, index) => {
		if (note === undefined) return [];
		const onNotes = notes.flatMap((other, at) =>
			at > index && other !== undefined && isOn(note.box, other.box) ? [`note ${index + 1} on note ${at + 1}`] : [],
		);
		const onNumbers = marks.flatMap((mark, at) => {
			const { x, y } = numberSpot(mark);
			const number = { left: x - 10, top: y - 10, width: 20, height: 20 };
			return at !== index && isOn(note.box, number) ? [`note ${index + 1} on number ${at + 1}`] : [];
		});
		return [...onNotes, ...onNumbers];
	});
}

describe("the notes on the picture", () => {
	it("GIVEN one mark WHEN it has a note THEN the note is under it, as ever", () => {
		const mark = box(100, 100, "Bigger");
		const [note] = placedNotes([mark], PAGE, widthOf);
		assert.deepEqual([note?.box, note?.isMoved], [{ left: 100, top: 124, width: 64, height: 30 }, false]);
		assert.deepEqual({ x: note?.box.left, y: note?.box.top }, noteSpot(mark, PAGE));
	});

	it("GIVEN ten marks close together WHEN each has a long note THEN none covers another or another's number, and all are on the page", () => {
		const marks = Array.from({ length: 10 }, (_, at) =>
			box(300 + (at % 2) * 70, 200 + Math.floor(at / 2) * 24, LONG),
		);
		assert.deepEqual(covered(marks), []);
		for (const note of placedNotes(marks, PAGE, widthOf)) {
			assert.ok(note);
			const { left, top, width, height } = note.box;
			assert.ok(left >= 0 && top >= 0 && left + width <= PAGE.width && top + height <= PAGE.height);
		}
	});

	it("GIVEN ten marks in the far corner of a phone WHEN each has a note THEN none covers another or another's number", () => {
		const phone = { width: 390, height: 780 };
		const marks = Array.from({ length: 10 }, (_, at) => box(320, 700 + at * 7, "Move this one to the left"));
		assert.deepEqual(covered(marks, phone), []);
	});

	it("GIVEN a note that had to move WHEN the picture is cut to the marks THEN all of it is in it", () => {
		const marks = Array.from({ length: 6 }, () => box(500, 400, LONG));
		const sent = sentArea({ marks, shows: "marks" }, PAGE, widthOf);
		for (const note of placedNotes(marks, PAGE, widthOf)) {
			assert.ok(note);
			const { left, top, width, height } = note.box;
			assert.ok(left >= sent.left && top >= sent.top);
			assert.ok(left + width <= sent.left + sent.width && top + height <= sent.top + sent.height);
		}
	});
});
