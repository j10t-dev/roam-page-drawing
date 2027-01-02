# Changelog

## [0.12.1]

### Fixed

- A marked photo that a message names with its folder, as `docs/bed.png`, couldn't be used in the message.
- A spot for words where nothing was written kept the old page waiting, so that Draw opened that instead of the page as it is now, and a message could go out with an empty mark.
- Where the browser has no room to keep a large page's picture, leaving the page asks first, as a reload loses the drawing.
- Notes reach the agent also while the server can't be reached.

## [0.12.0]

### Added

- What a picture drawn by another plugin shows under each mark is told to the agent, if that plugin says it: `j10t-page-drawing/contract.web` has the place for it. The 3D view of `j10t.viewer-3d` names the part since 0.6.0.

## [0.11.0]

### Changed

- The page can be drawn on at once: it took from a quarter of a second to several seconds before. What you draw on is the page as it was when you pressed, also while the picture of it is still being made behind it.
- **Send** gives the page back at once. The button at the top says that the drawing is being sent and then where it went. If it can't be sent, the drawing comes back with the reason.

## [0.10.1]

### Fixed

- In a chat that works on another machine than Roam's own, the agent wasn't shown the picture, only told where it lies. Roam 1.12 can't read a file there when a message names it. The picture now comes with the notes, until a Roam that can.

## [0.10.0]

### Fixed

- A 3D drawing, such as the one in a 3D view, was missing from the picture.
- A long note on the picture could cover another mark's note or number. Notes now move out of each other's way.
- On a photo, closing without **Use in message** dropped what was drawn. It is there when the photo is opened again.

## [0.9.2]

### Added

- In "Send to" each coordinator has its workspace's droid beside its name, as in the sidebar. Your move 0.11.1 draws them: without it the names stand alone.

## [0.9.1]

### Fixed

- Small pictures that a style puts on the page, such as the ones in the sidebar, were sometimes missing in the picture. Holding the page still takes about 0.1 seconds longer.

## [0.9.0]

### Added

- Click the same spot again to take more around it: from one choice to all of them, to the card, to the conversation. After the largest it starts again. What you wrote in the note stays. A click on something with a kept note opens that note.

### Changed

- A click takes one line: a step with its tick box, a choice with all its lines, a row of a table, a list or the sidebar. Before, a click in a question took a whole block or only the spot.
- Names keep a space where a new line starts, and words in a plain box have a name too.

## [0.8.0]

### Changed

- A photo in the message shows small beside **Send**, with **Draw** on it, instead of a line below the message box.
- Drawing on a photo is made for a finger too: two fingers zoom, **Undo** takes one step back, and the buttons are as large as a thumb needs. Words are a tool of their own.

### Added

- `j10t-page-drawing/photo-pad`, the drawing on a photo without anything of Roam, for the page a phone opens.

## [0.7.0]

### Added

- **Draw on the photo**, below a message with a photo in it: circle what you mean, point at it or write on it, and the marked photo takes the plain one's place in the message.

## [0.6.0]

### Added

- The message in the chat lists your notes by their numbers. Its agent ticks each one off once it has done and checked it, with a line on what is different now. The others stay open.

## [0.5.0]

### Added

- HTML widgets are in the picture, and you can click a thing inside one. The agent reads the widget's name and id, and what you clicked in it. It works for widgets you may change; others stay a striped box.

### Fixed

- After a click on a second thing the cursor is in its note again. A finger that rolls a little still clicks.
- Headers that stick, rules a script added and pictures only the page itself can read show in the picture.

## [0.4.0]

### Added

- Click a thing on the held page and its note opens on it. A mouse over it shows what a click would take: the whole button or link, a message, a line of text, or the spot in free room. Dragging still draws.

### Changed

- A place above and beside a thing is told as both.

### Fixed

- In a long conversation the picture showed the messages a little higher or lower than they stood.

## [0.3.0]

### Changed

- Each box, arrow and line takes a note of its own, written right at it. It opens when you draw one; press a mark in the list to open it again. Enter keeps the note and sends nothing. Notes show on the picture, and the agent reads each with its mark.
- Escape closes an open note first, then the drawing.

## [0.2.0]

### Changed

- The picture shows the page around your marks by itself, with room around them. **Whole page** and **Part I choose** are beside it, and take the place of Crop.
- What is sent stays bright and the rest is dimmed, and a small preview stands beside the message.
- No mark is ever left out of the picture or the words.
- Enter sends and Shift+Enter makes a new line. In words on the picture, Enter keeps them.
- What is not all in the picture isn't named to the agent, nor is a file's path in the page's address.
- A box that can't be shown, such as an HTML widget, says so.

### Fixed

- In a large window the picture was laid out wrongly, and Crop dimmed the wrong part.
- The page no longer moves while marks are added, and a second finger no longer changes a mark.
- An empty drawing no longer comes back with an old page. Two tabs no longer mix theirs.
- Ticked boxes show ticked. Text being edited in a document shows as a box that says it isn't shown, not as nothing.
- A session that is gone is no longer shown as another one, and Send says why it can't be pressed.

## [0.1.0]

### Added

- Hold any page still, draw boxes, arrows, lines and words on it, crop it, and send it to a session's agent with the names of the parts under each mark.
