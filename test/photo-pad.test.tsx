// Drawing on a photo with a finger, on a canvas as wide as a phone. The photo is green and has the Pixel's size.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { componentPage } from "@earendil-works/pi-roam/v1/testing/component";
import { markedName, type PhotoPad, photoPad } from "../photo-pad.ts";

type Spot = readonly [number, number];

describe("a photo drawn on with a finger", () => {
	type Opened = {
		readonly pad: PhotoPad;
		readonly canvas: HTMLCanvasElement;
		readonly asked: number[];
		readonly changes: number[];
		readonly finger: (type: "down" | "move" | "up", id: number, spot: Spot) => void;
		readonly circle: (x: number, y: number) => void;
	};

	const open = async ({ width = 3072, height = 4080 } = {}): Promise<Opened> => {
		await componentPage({ as: "owner" });
		const plain = Object.assign(document.createElement("canvas"), { width, height });
		const pen = plain.getContext("2d");
		assert.ok(pen);
		pen.fillStyle = "rgb(0 128 0)";
		pen.fillRect(0, 0, width, height);
		const photo = new Image();
		photo.src = plain.toDataURL("image/jpeg");
		await photo.decode();
		const canvas = document.createElement("canvas");
		canvas.style.cssText = "position:fixed;left:0;top:0;width:390px;height:600px";
		// Only a real finger can be captured.
		canvas.setPointerCapture = () => {};
		document.body.append(canvas);
		const asked: number[] = [];
		const changes: number[] = [];
		const pad = photoPad(canvas, photo, {
			marks: [],
			onChange: (marks) => changes.push(marks.length),
			onWords: () => asked.push(1),
		});
		const finger: Opened["finger"] = (type, id, [clientX, clientY]) =>
			void canvas.dispatchEvent(
				new PointerEvent(`pointer${type}`, {
					bubbles: true,
					pointerId: id,
					isPrimary: id === 1,
					pointerType: "touch",
					clientX,
					clientY,
				}),
			);
		const circle: Opened["circle"] = (x, y) => {
			finger("down", 1, [x + 60, y]);
			for (let turn = 0.3; turn < 6.3; turn += 0.3)
				finger("move", 1, [x + 60 * Math.cos(turn), y + 60 * Math.sin(turn)]);
			finger("up", 1, [x + 60, y]);
		};
		return { pad, canvas, asked, changes, finger, circle };
	};

	/** What `photo` is like: its size, and the middle of its pixels in the colour of the marks, in parts of its size. */
	const lookAt = async (
		photo: Blob,
	): Promise<{ readonly size: Spot; readonly pink: number; readonly middle: Spot }> => {
		const image = await createImageBitmap(photo);
		const canvas = Object.assign(document.createElement("canvas"), { width: 400, height: 400 });
		const pen = canvas.getContext("2d");
		assert.ok(pen);
		pen.drawImage(image, 0, 0, 400, 400);
		const { data } = pen.getImageData(0, 0, 400, 400);
		const pink = Array.from({ length: 160_000 }, (_, at) => at).filter(
			(at) => (data[4 * at] ?? 0) > 150 && (data[4 * at + 1] ?? 255) < 90,
		);
		const mean = (of: (at: number) => number): number =>
			Math.round((10 * pink.reduce((sum, at) => sum + of(at), 0)) / pink.length / 400) / 10;
		return {
			size: [image.width, image.height],
			pink: pink.length,
			middle: [mean((at) => at % 400), mean((at) => Math.floor(at / 400))],
		};
	};

	it("GIVEN a photo of the Pixel's size WHEN a finger goes around something THEN the marked photo has the circle there, as large as it was", async () => {
		const { pad, canvas, circle } = await open();
		circle(195, 300);

		const marked = await lookAt(await pad.marked());
		assert.deepEqual(marked.size, [3072, 4080]);
		assert.ok(marked.pink > 200, `${marked.pink} pink pixels`);
		assert.deepEqual(marked.middle, [0.5, 0.5]);
		assert.equal(getComputedStyle(canvas).touchAction, "none", "the page stays where it is under the finger");
	});

	it("GIVEN a stroke just begun WHEN a second finger comes THEN nothing is drawn, and the two zoom to where they are", async () => {
		const { pad, finger, circle } = await open();
		finger("down", 1, [150, 150]);
		finger("move", 1, [152, 156]);
		finger("down", 2, [190, 190]);
		finger("move", 1, [90, 90]);
		finger("move", 2, [250, 250]);
		finger("up", 2, [250, 250]);
		finger("move", 1, [300, 300]);
		finger("up", 1, [300, 300]);
		assert.equal(pad.marks().length, 0);

		circle(170, 170);

		// The photo is 366 wide from 12, and 486 high from 57. Between the fingers was 171, 173: 0.43 and 0.24 of it.
		const { middle } = await lookAt(await pad.marked());
		assert.deepEqual(middle, [0.4, 0.2]);
		const [mark] = pad.marks();
		assert.ok(mark?.kind === "line");
		const xs = mark.points.map(({ x }) => x);
		assert.ok(Math.max(...xs) - Math.min(...xs) < 80, "as small on the photo as it was zoomed");
	});

	it("GIVEN two marks WHEN one step is taken back THEN the first is left, and then none", async () => {
		const { pad, changes, circle } = await open();
		circle(150, 200);
		circle(200, 400);
		pad.stepBack();
		assert.equal(pad.marks().length, 1);
		pad.stepBack();
		pad.stepBack();
		assert.deepEqual(changes, [1, 2, 1, 0]);
	});

	it("GIVEN the words tool WHEN a spot is tapped and words are written THEN they are on the photo there, and no words leave nothing", async () => {
		const { pad, asked, finger } = await open();
		pad.use("words");
		finger("down", 1, [120, 200]);
		finger("up", 1, [120, 200]);
		assert.equal(asked.length, 1);
		pad.write("  ");
		assert.equal(pad.marks().length, 0);

		finger("down", 1, [120, 200]);
		finger("up", 1, [120, 200]);
		pad.write("this corner");

		const [mark] = pad.marks();
		assert.deepEqual([mark?.kind, mark?.text], ["words", "this corner"]);
		assert.ok((await lookAt(await pad.marked())).pink > 200);
	});

	it("GIVEN a spot tapped for words WHEN two fingers zoom before they are written THEN they are still put there", async () => {
		const { pad, finger } = await open();
		pad.use("words");
		finger("down", 1, [120, 200]);
		finger("up", 1, [120, 200]);
		finger("down", 1, [100, 300]);
		finger("down", 2, [200, 300]);
		finger("move", 2, [300, 300]);
		finger("up", 1, [100, 300]);
		finger("up", 2, [300, 300]);
		pad.write("this corner");

		assert.equal(pad.marks()[0]?.text, "this corner");
	});

	it("GIVEN a photo zoomed in WHEN the keyboard takes room from it THEN it stays zoomed on the same spot", async () => {
		const { pad, canvas, finger, circle } = await open();
		finger("down", 1, [185, 300]);
		finger("down", 2, [205, 300]);
		finger("move", 1, [155, 300]);
		finger("move", 2, [235, 300]);
		finger("up", 1, [155, 300]);
		finger("up", 2, [235, 300]);
		canvas.style.height = "300px";
		await new Promise((resolve) => setTimeout(resolve, 200));
		circle(195, 150);

		const [mark] = pad.marks();
		assert.ok(mark?.kind === "line");
		const xs = mark.points.map(({ x }) => x);
		// Without the zoom, 120 pixels would be more than 200 of the photo's 452.
		assert.ok(Math.max(...xs) - Math.min(...xs) < 80, `${Math.max(...xs) - Math.min(...xs)} wide`);
		assert.deepEqual((await lookAt(await pad.marked())).middle, [0.5, 0.5]);
	});

	it("GIVEN a tap with the circle WHEN the finger hardly moved THEN nothing is drawn", async () => {
		const { pad, finger } = await open();
		finger("down", 1, [120, 200]);
		finger("move", 1, [122, 201]);
		finger("up", 1, [122, 201]);
		assert.equal(pad.marks().length, 0);
	});

	it("GIVEN a mark WHEN the phone is turned on its side THEN the mark stays where it is on the photo", async () => {
		const { pad, canvas, circle } = await open();
		circle(195, 300);
		const before = JSON.stringify(pad.marks());
		canvas.style.width = "800px";
		canvas.style.height = "300px";
		await new Promise((resolve) => setTimeout(resolve, 200));

		assert.equal(JSON.stringify(pad.marks()), before);
		const pen = canvas.getContext("2d");
		assert.ok(pen);
		const ratio = canvas.width / 800;
		// The photo, 300 high less its edge, stands in the middle: green there, and not at the sides.
		const at = (x: number, y: number): number[] => [...pen.getImageData(x * ratio, y * ratio, 1, 1).data];
		assert.ok((at(400, 150)[1] ?? 0) > 100);
		assert.equal(at(100, 150)[3], 0);
	});

	it("GIVEN a photo of 50 megapixels WHEN it is marked THEN the marked one is small enough to make on a phone", async () => {
		const { pad, circle } = await open({ width: 8160, height: 6144 });
		circle(195, 300);
		assert.deepEqual((await lookAt(await pad.marked())).size, [4096, 3084]);
	});
});

describe("the name of a marked photo", () => {
	for (const { name, expected } of [
		{ name: "bed.png", expected: "bed (marked).jpg" },
		{ name: "bed (marked).jpg", expected: "bed (marked).jpg" },
		{ name: "~/garden.2027/bed.png", expected: "bed (marked).jpg" },
	])
		it(`GIVEN ${name} THEN it is ${expected}, a file's name and no folder's`, () => {
			assert.equal(markedName(name), expected);
		});
});
