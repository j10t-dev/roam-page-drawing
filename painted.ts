/**
 * Resolves once what is on the page now has been drawn on the screen, so that what takes long keeps nobody waiting for it.
 * A page nobody sees is never drawn: there, after a moment.
 */
export function painted(): Promise<void> {
	return new Promise((done) => {
		requestAnimationFrame(() => setTimeout(done));
		setTimeout(done, 200);
	});
}
