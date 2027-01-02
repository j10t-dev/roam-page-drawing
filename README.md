# Draw on the page

Press one button and the page you are looking at holds still. Draw on it, write what should change, and send it to an agent, which gets the picture and the names of the parts under your marks.

![A page of Pi Roam held still, with an arrow drawn from the chat to just above the Pi symbol. The part around the arrow is bright, the rest is dimmed. Below are the tools, a small preview, the message and the session it goes to](docs/drawing.png)

## Install

```sh
pi-roam plugin install git:github.com/j10t-dev/roam-page-drawing
```

Needs Pi Roam 1.12 or a newer 1.x.

## Use it

1. Press the crossed pen and ruler at the top right of any page. On a phone it may be under **⋯**. It is also in ⌘K as **Draw on this page**, where you can give it a key. A key also catches an open menu, which a press on the button closes.
2. Click a thing: a button, a heading, a line, a choice, or free room. Click the same spot again to take more around it; after the largest it starts again. Or drag around something, or pick **Arrow**, **Line** or **Words** and drag. Each gets a number and opens a note right there. Write what you mean and press Enter: that keeps the note and sends nothing. Press a mark in the list below to change its note; the × takes it back.
3. What stays bright is what is sent, and a small preview shows it. That is the page around your marks unless you pick **Whole page** or **Part I choose**. A mark is never left out.
4. Add a message about it all if you like, and choose the session if it isn't the open one. Press **Send**, or Enter in the message. Shift+Enter makes a new line.

Closing the drawing keeps it, also when you reload the page: the button has a dot while one waits. The bin throws it away.

What isn't in the picture isn't told in words either.

## See what is done

Your message in the chat lists your notes by their numbers, with "0 of 3 done" above them. The agent ticks one off once it has done and checked it, and its line under the note says what is different now. What it couldn't do stays open.

## On a photo

A photo in the message you are writing shows small beside **Send**, with **Draw**. Press it and the photo opens large. Go around what you mean, point an arrow at it or put words on it; on a phone one finger draws and two zoom. **Use in message** puts the marked photo in the message in place of the plain one, as a file of its own. The plain file stays as it was. Close without it, and what you drew is there when you open the photo again.

![A phone: a message with a small photo and Draw beside Send, and the photo opened with a pink circle around a crack and the words "splits here"](docs/photo.png)

## What the agent gets

Your own message in the chat, with the picture attached, and for each mark what lies around it, under it and next to it:

```
For both plans, please.

The picture is a page of Pi Roam with my drawing on it. The page was 1280 × 900 px, at `/w/…`. The picture shows X 0 to 800, Y 290 to 900 of it.

1. A small usage bar
   An arrow from X 640, Y 450 to X 32, Y 838. What follows is about its tip.
   Inside: sidebar "Projects and sessions" (`data-coding-sidebar`).
   Nearest: above link "Home" (`data-coding-pi-mark`).
```

On a 3D view of `j10t.viewer-3d` it also says which part lies under the mark and where on it:

```
   Drawn there: "Hopper with strip - W60.stl", at X 12.4, Y 0, Z 31 in the file's millimetres, on a side that faces front.
```

The names in code are attributes in Roam's own markup. An agent that searches Roam's source for one finds the component.

## How it works

- **At the press** the page's own elements are copied in one go, without what is far out of view, and the copy is what you draw on. So it is there at once, and stays as it was however the page goes on.
- **The picture** is drawn by your browser from that copy and the page's styles, behind what you draw on, in about half a second. Nothing asks for permission, and nothing outside the page can be in it. The browser's own screen capture was the other way: Firefox offers only whole windows or screens for it, and browsers on Android don't have it.
- **The names** come from what screen readers use and from the `data-…` attributes Roam gives its parts, read at the same moment.
- **Notes** on the picture never cover each other or another mark's number. One that has to move away from its mark is tied to its number by a dashed line.
- **The styles** are read once, when the page has nothing else to do, and kept until it is loaded again.
- **3D drawings** can often be read only at the moment they are made. So a canvas that reads as empty is made a pixel lower for a moment, read as its program draws it anew, and given its size back.
- **What a canvas shows** only the plugin that draws on it knows. It is asked to remember that at the press, which takes no time, and what lies under your marks once you send.
- **Widgets:** a page may not look into one. So Roam is asked to run a little code in each open widget, as its agents can: the widget pictures itself and names its parts. Until it has, its place is an empty box, and a click on it then means the thing that turns out to be there. Nothing in it is changed. What it answers is checked before it is used.
- **Ticks** are kept on Pi's server with the session, and go with it. Only the agents of the session you sent the notes to can tick them off.
- **Until you send it,** a drawing is kept in your browser alone. Sent, its picture is an attachment like any other, on the machine the session works on.

## Limits

- **Other sites' frames and text being edited in a document show as a striped box** that says so. So does a widget you may only look at, or one that doesn't answer within three seconds. Their place still reaches the agent.
- A 3D drawing is missing from the picture if its program doesn't draw again when its canvas changes size, and isn't drawing all the time. The 3D view of `j10t.viewer-3d` does.
- A line drawn by hand counts as the box around it, as it may go round a thing or across it. The agent is told so.
- What a canvas shows under a mark is told only until you reload the page: a drawing sent after that says which canvas it is on, and no more.
- With more notes than there is room for, one lies on another.
- The picture can differ from the page by a pixel here and there. Animations stand still at their end.
- While a drawing is being sent, the button opens no new one.
- What you draw in the first second is kept for a reload once the picture is there. Until then the browser asks before it leaves the page; an update of this plugin in that second loses it.
- A session that works on no machine can't take a picture.
- In a new chat you can draw on a photo once the first message is sent: before that, Roam has not put the photo on a machine yet.
- What you drew on a photo and didn't use is kept until you reload or close the page. Photos are JPEG, PNG and WebP files; the marked one is a JPEG of at most 4096 pixels.
- The list of sessions holds the first page of them, by when they were last used.
- A tick is the agent's word. It is told to check first, but nothing checks for it.
- Messages sent before version 0.6 have no list.
- The agent is told names Roam's markup has today. An update of Roam may change them; the picture stays right.

## For agents

`tools.j10t__page_drawing__tools__done({ drawing, number, did })` ticks one note off and answers `{}`. `drawing` is the id in the message's mention of the notes, `did` one short line for the person. A number the drawing doesn't have is refused. A place can switch the tool off in its Settings, under Agent tools.

## For other plugins

A plugin that draws on a canvas can say what is drawn under a mark. Depend on this repository for its contract, and add a reader in the plugin's `web.tsx`:

```ts
import { canvasReader } from "j10t-page-drawing/contract.web";

canvasReader(self, {
	reader: "acme.maps.map",
	hold: (canvas) => {
		const map = mapOn(canvas);
		if (map === undefined) return undefined;
		const shown = map.view(); // as it is now: a person waits for this
		return (area) => shown.placesIn(area).map(({ name }) => `"${name}"`);
	},
});
```

`area` is in CSS pixels from the window's top left corner, without width and height for a spot. Each thing it covers is one short piece of a sentence, the most covered first. If it throws, the page reports that and the drawing goes without it. Where this plugin isn't installed, nobody asks, and the page reports once that nobody does (`registry_undeclared`).

## Develop

```sh
npm install --ignore-scripts
npm run format
npm run build:look-inside   # after a change of what runs inside widgets
npm run check
npm test            # some need Chrome or Chromium
npm run test:page   # needs Chrome or Chromium
git config core.hooksPath scripts/hooks   # once: a push then runs the check and the tests, and stops if one fails
```

MIT.
