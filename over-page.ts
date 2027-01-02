// A layer over the whole page that is there at once however much is on the page. A modal dialog isn't: the browser then
// goes through all that is behind it, a fifth of a second in a long chat. So this does by hand what a modal one brings.

import { type RefObject, useEffect, useLayoutEffect } from "react";

/**
 * Shows the dialog in `layer` over the page while it `isShown`, with the cursor in it, and gives the cursor back after.
 * Answers what the dialog needs: `onEscape` is called for Escape, but not where that closes an open list in it.
 */
export function useOverPage(
	layer: RefObject<HTMLDialogElement | null>,
	{ isShown, onEscape }: { readonly isShown: boolean; readonly onEscape: () => void },
) {
	useLayoutEffect(() => {
		const dialog = layer.current;
		if (dialog === null || !isShown) return;
		const before = document.activeElement;
		dialog.showPopover();
		dialog.focus({ preventScroll: true });
		/** Nothing behind it takes the cursor, as with Tab from its last button. */
		const keep = ({ target }: FocusEvent): void => {
			if (target instanceof Node && !dialog.contains(target)) dialog.focus({ preventScroll: true });
		};
		document.addEventListener("focusin", keep);
		return () => {
			document.removeEventListener("focusin", keep);
			if (dialog.isConnected) dialog.hidePopover();
			if (before instanceof HTMLElement) before.focus({ preventScroll: true });
		};
	}, [layer, isShown]);
	// Heard wherever the cursor is: it is nowhere once the note it was in has closed.
	useEffect(() => {
		if (!isShown) return;
		const hear = (event: KeyboardEvent): void => {
			if (event.key !== "Escape" || event.isComposing) return;
			if (layer.current?.querySelector('[role="listbox"]')) return;
			event.preventDefault();
			onEscape();
		};
		document.addEventListener("keydown", hear, { capture: true });
		return () => document.removeEventListener("keydown", hear, { capture: true });
	}, [layer, isShown, onEscape]);
	return { "aria-modal": true, popover: "manual", tabIndex: -1 } as const;
}
