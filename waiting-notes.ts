// The notes a session's agent got that the server doesn't know of yet. A message reaches the agent also while the server
// can't be reached, and its notes must still be there to tick off later.

/** Notes waiting to be handed in, by their drawing. */
export class WaitingNotes {
	readonly #numbers = new Map<string, readonly number[]>();

	/** The notes `numbers` of `drawing` have reached the agent. */
	add(drawing: string, numbers: readonly number[]): void {
		this.#numbers.set(drawing, numbers);
	}

	/** Hands those of `drawing` in with `send`, if they still wait. They wait on when that fails. */
	async handIn(drawing: string, send: (numbers: number[]) => Promise<unknown>): Promise<void> {
		const numbers = this.#numbers.get(drawing);
		if (numbers === undefined) return;
		await send([...numbers]);
		this.#numbers.delete(drawing);
	}
}
