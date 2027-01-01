import { drawingPlugin } from "./plugin.ts";

/** The texts people read. */
export const messages = drawingPlugin.messages({
	en: {
		draw: "Draw on this page",
		drawAgain: "Go on with your drawing",
		sentTo: (session: string) => `Drawing sent to ${session}`,
		failed: (why: string) => `The page couldn’t be held still: ${why}`,
		page: "The page, held still. Drag on it to draw.",
		tools: "What to draw",
		box: "Box",
		arrow: "Arrow",
		line: "Line",
		words: "Words",
		cut: "Crop",
		marks: "Your marks",
		mark: (number: number, kind: string, place: string) =>
			place === "" ? `${number} ${kind}` : `${number} ${kind} · ${place}`,
		takeBack: (number: number) => `Take back ${number}`,
		wholePage: "Send the whole page",
		wordsLabel: "Words on the picture",
		wordsHint: "What should it say?",
		keep: "Keep",
		sentence: "Your message",
		sentenceHint: "What should change? The picture goes with it.",
		to: "Send to",
		chooseSession: "Choose a session…",
		inPlace: (session: string, place: string) => `${session} · ${place}`,
		send: "Send",
		close: "Close, and keep the drawing",
		throwAway: "Throw the drawing away",
		mayNotSend: "You can’t send to this session’s agent.",
		noMachine: "This session works on no machine, so a picture can’t be attached. Choose another session.",
		notAttached: "The picture couldn’t be attached. Your drawing is still here.",
	},
});
