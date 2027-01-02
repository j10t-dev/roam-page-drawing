// The held page as the browser itself draws it, from the copy of its elements: there at once, where its picture takes a
// while. In a shadow root, so that nothing on the page finds its elements twice.

import { type ReactNode, type RefObject, useLayoutEffect, useRef } from "react";
import styles from "./draw-layer.module.css";
import { type HeldPage, type PageStyles, STANDS_STILL } from "./page-picture.ts";

/** A page just held, and the styles it is shown with. */
export type HeldCopy = { readonly held: HeldPage; readonly pageStyles: PageStyles };

/** `copy` right under `canvas`, as large. */
export function HeldCopyView({
	copy: { held, pageStyles },
	canvas,
}: {
	readonly copy: HeldCopy;
	readonly canvas: RefObject<HTMLCanvasElement | null>;
}): ReactNode {
	const host = useRef<HTMLDivElement>(null);
	useLayoutEffect(() => {
		if (host.current === null) return;
		const shadow = host.current.shadowRoot ?? host.current.attachShadow({ mode: "open" });
		const still = new CSSStyleSheet();
		still.replaceSync(STANDS_STILL);
		shadow.adoptedStyleSheets = [...pageStyles.forShadow(), still];
		shadow.replaceChildren(held.copy);
	}, [held, pageStyles]);
	useLayoutEffect(() => {
		const place = (): void => {
			if (host.current === null || canvas.current === null) return;
			const { offsetLeft, offsetTop, offsetWidth } = canvas.current;
			host.current.style.transform = `translate(${offsetLeft}px, ${offsetTop}px) scale(${offsetWidth / held.width})`;
		};
		place();
		// The canvas is smaller once there is more below it, also without another size of the window.
		const observer = new ResizeObserver(place);
		for (const sized of [canvas.current, canvas.current?.parentElement]) if (sized) observer.observe(sized);
		return () => observer.disconnect();
	}, [held, canvas]);
	return (
		<div
			aria-hidden
			className={styles.copy}
			data-page-drawing-copy=""
			inert
			ref={host}
			style={{ inlineSize: held.width, blockSize: held.height, background: held.backdrop }}
		/>
	);
}
