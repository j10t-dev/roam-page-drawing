// A drawing made and sent in a real session, on a still page of two colours.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { type SessionId, sessionOf } from "@earendil-works/pi-roam/v1";
import { AgentConversation, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { type ComponentPage, componentPage } from "@earendil-works/pi-roam/v1/testing/component";
import { waitFor } from "@testing-library/dom";
import { type ReactNode, useState } from "react";
import { DrawLayer } from "../draw-layer.tsx";
import type { Drawing, StillGround } from "../drawing.ts";

const LONG = { timeout: 30_000 };

/** A page 400 × 200, green on its left half and blue on its right, with one part: its left half. */
function stillPage(): { readonly still: StillGround; readonly picture: HTMLCanvasElement } {
	const canvas = Object.assign(document.createElement("canvas"), { width: 400, height: 200 });
	const pen = canvas.getContext("2d");
	assert.ok(pen);
	pen.fillStyle = "rgb(0 128 0)";
	pen.fillRect(0, 0, 200, 200);
	pen.fillStyle = "rgb(0 0 255)";
	pen.fillRect(200, 0, 200, 200);
	const parts = [
		{ name: 'sidebar "Places"', mark: "", area: { left: 0, top: 0, width: 200, height: 200 }, within: null },
		{ name: 'line "Dig"', mark: "", area: { left: 40, top: 100, width: 100, height: 20 }, within: 0 },
		{ name: 'line "Sow"', mark: "", area: { left: 40, top: 120, width: 100, height: 20 }, within: 0 },
		{ name: 'message "You"', mark: "", area: { left: 290, top: 60, width: 100, height: 130 }, within: null },
		{ name: 'button "Go"', mark: "", area: { left: 240, top: 10, width: 30, height: 20 }, within: null },
	];
	return { still: { id: "still", address: "/w/pi", width: 400, height: 200, parts }, picture: canvas };
}

describe("a drawing on a still page", () => {
	type Opened = ComponentPage & {
		readonly sent: string[];
		readonly closed: string[];
		readonly drag: (from: Spot, to: Spot) => Promise<void>;
	};
	type Spot = readonly [number, number];

	/** The owner's page with an empty drawing open, to go to a session named "Plans". */
	const open = async (): Promise<Opened> => {
		const page = await componentPage({ as: "owner" });
		const session = await page.things.makeWorkspace({
			workspace: page.team,
			kind: SessionWorkspace.name,
			name: "Plans",
			input: { model: null, location: null },
			by: { kind: "person", person: page.person },
		});
		const sent: string[] = [];
		const closed: string[] = [];
		page.render(
			<Layer
				onClose={() => closed.push("closed")}
				onSent={(name) => sent.push(name)}
				session={sessionOf(session)}
				{...stillPage()}
			/>,
		);
		const canvas = await page.screen.findByRole("img", { name: /held still/ });
		const at = ([x, y]: Spot): { x: number; y: number } => {
			const { left, top, width, height } = canvas.getBoundingClientRect();
			return { x: left + (x / 400) * width, y: top + (y / 200) * height };
		};
		const drag = async (from: Spot, to: Spot): Promise<void> => {
			await page.user.mouse.move(at(from));
			await page.user.mouse.down();
			await page.user.mouse.move(at(to));
			await page.user.mouse.up();
		};
		return { ...page, sent, closed, drag };
	};
	const press = async (page: ComponentPage, name: string): Promise<void> =>
		page.user.click(await page.screen.findByRole("button", { name }, LONG));
	const canSend = (page: ComponentPage): Promise<void> =>
		waitFor(
			() => assert.equal((page.screen.getByRole("button", { name: "Send" }) as HTMLButtonElement).disabled, false),
			LONG,
		);

	it("GIVEN a box with a note, words and a message WHEN a send fails and is tried again THEN both go under one id, with the picture, and the drawing was kept", async () => {
		const page = await open();
		const submits = page.calls.hold(AgentConversation, "submit");
		await page.drag([20, 20], [150, 60]);
		await page.user.type(await page.screen.findByLabelText("Your note on 1"), "Too wide");
		await canSend(page);
		await page.user.keyboard("{Enter}");
		await waitFor(() => assert.equal(page.screen.queryByLabelText("Your note on 1"), null));
		await press(page, "Words");
		await page.drag([30, 100], [30, 100]);
		await page.user.type(await page.screen.findByLabelText("Your note on 2"), "here");
		await page.user.keyboard("{Enter}");
		await page.user.type(await page.screen.findByLabelText("Your message"), "A bar.");
		await page.user.keyboard("{Shift>}{Enter}{/Shift}Small.");
		await canSend(page);

		await page.user.keyboard("{Enter}");
		const [refused] = (await submits.made).args as [Sent];
		const layer = document.querySelector("[data-page-drawing]");
		assert.equal(layer?.checkVisibility(), false, "the page is free while it is sent");
		// The first call there was is this one: Enter in a note had sent nothing.
		assert.match(refused.parts[0], /^A bar\./);
		submits.refuse(new Error("the line dropped"));
		await page.screen.findByText(/the line dropped/, {}, LONG);
		assert.equal(layer.checkVisibility(), true);
		const second = page.calls.hold(AgentConversation, "submit");
		await press(page, "Send");
		const [taken] = (await second.made).args as [Sent];
		second.release();

		await waitFor(() => assert.deepEqual(page.sent, ["Plans"]), LONG);
		assert.equal(taken.requestId, refused.requestId);
		const [said, notes, , details, picture] = taken.parts;
		assert.equal(said, "A bar.\nSmall.\n\n");
		assert.deepEqual(notes, {
			kind: "mention",
			type: "j10t.page-drawing.notes",
			subject: {
				drawing: taken.requestId,
				notes: [
					{ number: 1, words: "Too wide" },
					{ number: 2, words: "here" },
				],
				picture: picture.subject,
			},
			label: "2 notes",
		});
		assert.match(details, /\n1\. Too wide\n {3}A box, X 20 to 150, Y 20 to 60\.\n {3}Inside: sidebar "Places"\./);
		assert.match(details, /\n2\. The words "here", at X 30, Y 100\./);
		assert.deepEqual([picture.type, picture.label], ["pi.files.file", "drawing on the page.png"]);
	});

	/** What a finger does to the page, by its events. */
	const fingersOn = async (
		page: ComponentPage,
	): Promise<(type: string, pointerId: number, spot: Spot) => Promise<void>> => {
		const canvas = page.screen.getByRole("img", { name: /held still/ });
		const { left, top, width, height } = canvas.getBoundingClientRect();
		canvas.setPointerCapture = () => {};
		return async (type: string, pointerId: number, [x, y]: Spot): Promise<void> => {
			canvas.dispatchEvent(
				new PointerEvent(type, {
					bubbles: true,
					pointerId,
					isPrimary: pointerId === 1,
					pointerType: "touch",
					clientX: left + (x / 400) * width,
					clientY: top + (y / 200) * height,
				}),
			);
			// The page draws between two events of a finger.
			await new Promise((painted) => requestAnimationFrame(painted));
		};
	};

	it("GIVEN a spot for words still without any WHEN a message is sent THEN the agent hears of no mark there", async () => {
		const page = await open();
		const submits = page.calls.hold(AgentConversation, "submit");
		await press(page, "Words");
		await page.drag([30, 100], [30, 100]);
		await page.screen.findByLabelText("Your note on 1");
		await page.user.type(await page.screen.findByLabelText("Your message"), "Smaller, please.");
		await canSend(page);

		await press(page, "Send");

		const [sent] = (await submits.made).args as [{ readonly parts: readonly unknown[] }];
		assert.doesNotMatch(JSON.stringify(sent.parts), /"number"|\\n1\. /);
		submits.release();
	});

	it("GIVEN a second finger on the page WHEN it moves and lifts THEN the first one's mark goes on as it was", async () => {
		const page = await open();
		const touch = await fingersOn(page);
		await touch("pointerdown", 1, [20, 20]);
		await touch("pointermove", 2, [380, 180]);
		await touch("pointerup", 2, [380, 180]);
		assert.equal(page.screen.queryByRole("list", { name: "Your marks" }), null);

		await touch("pointermove", 1, [150, 60]);
		await touch("pointerup", 1, [150, 60]);

		await page.screen.findByRole("list", { name: "Your marks" }, LONG);
	});

	it("GIVEN a thing on the page WHEN a finger taps it and rolls a little THEN it is clicked, not drawn around", async () => {
		const page = await open();
		const touch = await fingersOn(page);

		await touch("pointerdown", 1, [20, 20]);
		await touch("pointermove", 1, [25, 24]);
		await touch("pointerup", 1, [25, 24]);

		await page.user.keyboard("Wider{Enter}");
		await waitFor(() =>
			assert.deepEqual(
				page.screen.getAllByRole("listitem").map((row) => row.textContent),
				["1 Clicked · Wider"],
			),
		);
	});

	it("GIVEN a thing on the page WHEN it is clicked THEN its note opens, and one still without a word goes along to the next click", async () => {
		const page = await open();
		await page.drag([20, 20], [20, 20]);
		await page.screen.findByLabelText("Your note on 1");

		await page.drag([250, 20], [251, 21]);
		// As a person does: straight on, without a press on the field.
		await page.user.keyboard("Wider{Enter}");

		await waitFor(() => assert.equal(page.screen.queryByLabelText("Your note on 1"), null));
		assert.deepEqual(
			page.screen.getAllByRole("listitem").map((row) => row.textContent),
			["1 Clicked · Wider"],
		);
	});

	it("GIVEN a line with a note begun WHEN the same spot is clicked again THEN the note is on what is around it, and goes on where it was", async () => {
		const page = await open();
		await page.drag([60, 110], [60, 110]);
		await page.user.keyboard("Too");
		await page.drag([61, 110], [61, 110]);
		await page.user.keyboard(" low");

		await waitFor(() =>
			assert.equal((page.screen.getByLabelText("Your note on 1") as HTMLTextAreaElement).value, "Too low"),
		);
		// Without words in it, the list says what it is on.
		await page.user.clear(page.screen.getByLabelText("Your note on 1"));
		const listed = (): (string | null)[] => page.screen.getAllByRole("listitem").map((row) => row.textContent);
		await waitFor(() => assert.deepEqual(listed(), ['1 Clicked · sidebar "Places"']));
		await page.drag([60, 110], [60, 110]);
		await waitFor(() => assert.deepEqual(listed(), ['1 Clicked · line "Dig"']));
	});

	it("GIVEN a kept note on a line WHEN a finger taps the line again, then the one right below it THEN the note opens as it was, and the other line gets one of its own", async () => {
		const page = await open();
		const touch = await fingersOn(page);
		const tap = async (spot: Spot): Promise<void> => {
			await touch("pointerdown", 1, spot);
			await touch("pointerup", 1, spot);
		};
		const listed = (): (string | null)[] => page.screen.getAllByRole("listitem").map((row) => row.textContent);
		await tap([60, 112]);
		await page.user.keyboard("Too low{Enter}");

		await tap([60, 112]);
		await page.user.clear(await page.screen.findByLabelText("Your note on 1"));
		await waitFor(() => assert.deepEqual(listed(), ['1 Clicked · line "Dig"']));
		await page.user.keyboard("Too low{Enter}");
		await tap([60, 124]);
		await page.user.keyboard("And this{Enter}");

		await waitFor(() => assert.deepEqual(listed(), ["1 Clicked · Too low", "2 Clicked · And this"]));
	});

	it("GIVEN a note begun on something large WHEN the spot is clicked again THEN what is typed still goes into it", async () => {
		const page = await open();
		await page.drag([330, 150], [330, 150]);
		await page.user.keyboard("All");
		await page.drag([330, 150], [330, 150]);
		await page.user.keyboard(" of it{Enter}");

		await waitFor(() =>
			assert.deepEqual(
				page.screen.getAllByRole("listitem").map((row) => row.textContent),
				["1 Clicked · All of it"],
			),
		);
	});

	it("GIVEN a line tapped with a finger WHEN the finger taps nearly there again THEN it takes more around it", async () => {
		const page = await open();
		const touch = await fingersOn(page);
		for (const spot of [
			[60, 110],
			[66, 104],
		] as const) {
			await touch("pointerdown", 1, spot);
			await touch("pointerup", 1, spot);
		}
		await waitFor(() =>
			assert.deepEqual(
				page.screen.getAllByRole("listitem").map((row) => row.textContent),
				['1 Clicked · sidebar "Places"'],
			),
		);
	});

	it("GIVEN a button of the page behind it WHEN the cursor goes there, and Escape is pressed THEN it comes back to the drawing, and Escape closes the open note, then the drawing", async () => {
		const page = await open();
		const behind = document.body.appendChild(document.createElement("button"));
		const layer = document.querySelector("[data-page-drawing]");
		// As Tab from the drawing's last button does.
		behind.focus();
		assert.ok(layer?.contains(document.activeElement));
		behind.remove();

		await page.drag([20, 20], [150, 60]);
		await page.screen.findByLabelText("Your note on 1");
		await page.user.keyboard("{Escape}");
		await waitFor(() => assert.equal(page.screen.queryByLabelText("Your note on 1"), null));
		assert.deepEqual(page.closed, []);
		await page.user.keyboard("{Escape}");
		assert.deepEqual(page.closed, ["closed"]);
	});

	it("GIVEN a click where nothing is, and a box WHEN the box is taken back THEN no mark is left", async () => {
		const page = await open();
		await page.drag([220, 20], [220, 20]);
		assert.equal(page.screen.queryByRole("list", { name: "Your marks" }), null);

		await page.drag([20, 20], [150, 60]);
		await page.user.click((await page.screen.findAllByRole("button", { name: "Take back 1" }, LONG))[0] as Element);

		await waitFor(() => assert.equal(page.screen.queryByRole("list", { name: "Your marks" }), null));
	});
});

type Mention = { readonly type: string; readonly label: string; readonly subject: unknown };
type Sent = { readonly requestId: string; readonly parts: [string, Mention, string, string, Mention] };

function Layer({
	still,
	picture,
	session,
	onClose,
	onSent,
}: {
	readonly still: StillGround;
	readonly picture: HTMLCanvasElement;
	readonly session: SessionId;
	readonly onClose: () => void;
	readonly onSent: (session: string) => void;
}): ReactNode {
	const [drawing, setDrawing] = useState<Drawing>({
		still: still.id,
		requestId: "first",
		marks: [],
		shows: "marks",
		sentence: "",
		session,
	});
	return (
		<DrawLayer
			drawing={drawing}
			onChange={(change) => setDrawing((now) => ({ ...now, ...change }))}
			onClose={onClose}
			onSending={() => {}}
			onSent={onSent}
			onThrowAway={() => {}}
			picture={picture}
			still={still}
		/>
	);
}
