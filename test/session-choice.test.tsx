// "Send to" in the open layer: who has a droid, where the names begin, and that closing the list keeps the drawing.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { type SessionId, sessionOf } from "@earendil-works/pi-roam/v1";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { type ComponentPage, componentPage } from "@earendil-works/pi-roam/v1/testing/component";
import { componentOf } from "@earendil-works/pi-roam/v1/web";
import { waitFor } from "@testing-library/dom";
import { type ReactNode, useRef, useState } from "react";
import { useOverPage } from "../over-page.ts";
import { CoordinatorDroid, SessionChoice } from "../session-choice.tsx";

const LONG = { timeout: 30_000 };

describe("the choice of a session", () => {
	/** The choice in a dialog, with the sessions "Garden", a coordinator with a droid, and "Seeds", which is chosen. */
	const open = async ({ hasDroids }: { readonly hasDroids: boolean }) => {
		const page = await componentPage({
			as: "owner",
			components: hasDroids ? [componentOf(CoordinatorDroid, TestDroid)] : [],
		});
		const make = async (name: string): Promise<SessionId> =>
			sessionOf(
				await page.things.makeWorkspace({
					workspace: page.team,
					kind: SessionWorkspace.name,
					name,
					input: { model: null, location: null },
					by: { kind: "person", person: page.person },
				}),
			);
		coordinator = await make("Garden");
		const seeds = await make("Seeds");
		const closed: string[] = [];
		page.render(<Layer first={seeds} onCancel={() => closed.push("layer")} />);
		return { page, closed };
	};
	const unfold = async (page: ComponentPage) => {
		await page.user.click(await page.screen.findByRole("combobox", { name: "Send to" }, LONG));
		return page.screen.findAllByRole("option", {}, LONG);
	};
	const nameStart = (option: HTMLElement, name: string): number => {
		const text = [...option.querySelectorAll("*")].find(
			(part) => part.childElementCount === 0 && part.textContent?.includes(name),
		);
		assert.ok(text);
		return text.getBoundingClientRect().left;
	};

	it("GIVEN a coordinator and a chat WHEN the list opens THEN only the coordinator has a droid, all names begin at one line, and a press chooses", async () => {
		const { page } = await open({ hasDroids: true });
		const options = await unfold(page);
		const [garden, seeds] = ["Garden", "Seeds"].map((name) =>
			options.find(({ textContent }) => textContent?.includes(name)),
		);
		assert.ok(garden && seeds);

		await waitFor(() => assert.ok(garden.querySelector("[data-test-droid]")));
		assert.equal(seeds.querySelector("[data-test-droid]"), null);
		assert.equal(nameStart(garden, "Garden"), nameStart(seeds, "Seeds"));
		await page.user.click(garden);

		const choice = page.screen.getByRole("combobox", { name: "Send to" });
		await waitFor(() => assert.match(choice.textContent ?? "", /^Garden/));
		assert.ok(choice.querySelector("[data-test-droid]"));
	});

	it("GIVEN nobody who draws droids WHEN Escape is pressed in the open list THEN the names stood alone, and only the list closes", async () => {
		const { page, closed } = await open({ hasDroids: false });
		const options = await unfold(page);
		assert.ok(options.some(({ textContent }) => textContent?.startsWith("Garden")));

		await page.user.keyboard("{Escape}");

		await waitFor(() => assert.equal(page.screen.queryByRole("option"), null));
		assert.deepEqual(closed, []);
	});
});

let coordinator: SessionId | undefined;

function TestDroid({ session }: { readonly session: SessionId }): ReactNode {
	return session === coordinator ? <i data-test-droid="" style={{ inlineSize: 24, blockSize: 22 }} /> : null;
}

/** As the real layer does, with the choice at its foot: the list has to open upwards. */
const FILLS_THE_PAGE = {
	display: "flex",
	alignItems: "end",
	boxSizing: "border-box",
	inlineSize: "100%",
	blockSize: "100dvh",
	maxInlineSize: "none",
	maxBlockSize: "none",
} as const;

function Layer({ first, onCancel }: { readonly first: SessionId; readonly onCancel: () => void }): ReactNode {
	const layer = useRef<HTMLDialogElement>(null);
	const [session, setSession] = useState(first);
	const overPage = useOverPage(layer, { isShown: true, onEscape: onCancel });
	return (
		<dialog ref={layer} style={FILLS_THE_PAGE} {...overPage}>
			<SessionChoice disabled={false} layer={layer} onChoose={setSession} session={session} />
		</dialog>
	);
}
