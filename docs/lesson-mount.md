# Mounting the editor in a lesson (PROTO Learn, batch B)

What PROTO Learn should pass to `mountEditor` once this branch is merged
(the usability plan, `proto-learn/docs/pilot/usability/plan.md`, batch B).
Everything here is in `src/lib.js`; nothing changes for a host that leaves
these options out.

## The options

In `proto-learn/src/components/BlockEditor.tsx`, for an editable editor
(never for `view`):

```ts
const editor = await ide.mountEditor(host, {
  libraries: librariesFor(ide, targetRef.current),
  send: targetRef.current === 'brain',
  toolbox,
  blocks,
  maxBlocks,
  maxInstances,
  view,
  codePreview: false,
  // new
  chrome: view ? 'full' : 'lesson',
  startScale: targetRef.current === 'brain' ? 1.1 : 1.0, // 1.0 beside a sandbox's world
  fitOnLoad: !view,
  onChange,
  onEscape,
})
```

and in `proto-learn/src/ide/lib.ts`, `IdeMountOptions` gains

```ts
  /** 'lesson': Send to Brain, Undo and Clear only, big tap areas, the flyout out of the way. */
  chrome?: 'full' | 'lesson'
  /** The blocks' starting zoom (0.65 unless given). */
  startScale?: number
  /** After every load(), zoom and scroll so the whole program is in view. */
  fitOnLoad?: boolean
```

and `IdeEditor` gains `fit(): boolean` (the whole program into view again;
false when there are no blocks).

The read-only program pictures (`view: true`) keep the full chrome; it has
no toolbar there anyway.

## The simplified menu in a lesson

One more option turns on the simplified menu (the full IDE's Simplified
Menu switch) for one editor. PROTO Learn passes it for every editor that
is not a picture, in `proto-lesson-engine/packages/code-tools/src/Editor.tsx`:

```ts
  simplified: !view,
```

and `IdeMountOptions` in `code-tools/src/ide.ts` has

```ts
  /** The simplified menu: no toolbox; categories down the left, a ring on every block and on the canvas. Older builds ignore it. */
  simplified?: boolean
```

The option puts the class `simplified` on the editor's root element
(`.proto-ide`), and only there: the page's body is left alone, so two
editors on one page each keep their own menu, and a picture never has one.
The menu's code (`mods/radialMenu.js`, `mods/notes.js`, `mods/toolbox.js`)
looks for the class on an element the canvas is inside; the full IDE puts
it on the body, so it works the same there.

What the learner gets, with `chrome: 'lesson'`:

- The toolbar is the lesson toolbar, whole: Send to Brain, Undo, Clear and
  the blocks-left count.
- No toolbox and no block list. The toolbox's categories are a column down
  the canvas's left edge (Motor, Time, Flow..., then Clipboard and Note).
  A tap on one opens a panel of its blocks beside the column; a tap on a
  block there puts it on the canvas, and a drag takes it out to where it
  is let go.
- A tap on a block opens its ring: Add (Above, Below, Note), Copy (Copy,
  Clipboard), Delete (Block and Stack when blocks hang under it), View
  (Collapse, Inputs), Select, Turn Off and Help. The full lesson chrome
  has no Disable or Note; with the menu, Turn Off and Note are back, in
  the ring.
- View, bottom right, is a ring of Tidy Up, Zoom In, Fit All, Zoom Out,
  Minimap, Collapse All, Expand All and Delete All. The zoom buttons and
  the trash are gone; a block dragged onto the category column is
  deleted.
- Devices stays bottom left.
- A number opens the number pad, as without the menu, with one more key
  across its top: Add Block, which puts a block in that slot instead of
  the number.
- The caps hold in the panels: a block the program has no room for
  (`maxBlocks`, `maxInstances`) is greyed out, and a tap on it says "No
  more of that block". The panels offer only the toolbox's blocks
  (`toolbox`, `blocks`).
- Send to Brain first checks the program as the Issues list does: an error
  stops it ("Fix the errors first"), a warning asks first ("Send with
  warnings?", Go Back or Send Anyway). The send event says `other` and
  `cancelled` for these (README.md).

The Python editor's simplified tools (`mods/lineSimplified.js`) still look
for the class on the page's body: a lesson has no Python editor.

## What the lesson chrome is

- Toolbar: Send to Brain first and largest (56px tall, the brand's dark
  blue), with a small line under it that says what a press does next
  (`First time: connect the brain`, `Puts your program on the brain`,
  `Plug in the brain, then press`, `This browser cannot send`; the button's
  `aria-label` says the same), Undo (48px), Clear (48px; asks "Clear the
  whole program?" in the editor's own pop-up, never `window.confirm`), and
  the blocks-left count as grey text at the far end ("1 block left").
  No project name, Export, Import, Cheatsheet, Disable or Note.
- The Task tab, the toolbox and its Devices button, and the zoom buttons
  are unchanged. The cheatsheet still opens from a block's help icon.
- Every number, dropdown and help icon on a block has a 44 by 44px place
  to tap at `startScale` (`src/mods/hitAreas.js`).
- The toolbox's flyout folds once a block is dragged out of it, and the
  block is scrolled wholly into view; a tap on a category opens it again.
  With `fitOnLoad`, a loaded program that does not fit beside the open
  flyout folds it too (on a 1080px iPad beside the 320px task panel the
  open flyout leaves a program about 330px).
- The Devices pop-up has a 56px Done button and asks before removing a
  device ("Remove fan?"). (Every mount, full chrome included: it lists
  only the device kinds the toolbox offers, and keeps a name typed in a
  card when the pop-up is closed straight from the field.)

## Send to Brain in a lesson

Nothing to pass: the lesson chrome is how the button knows (README.md,
"Send to Brain").

- Only a brain's drive is taken. A folder whose name is not a brain's
  (`CIRCUITPY`, or one that starts with `PROTO`; README.md has the rule)
  is refused in the pop-up as it is picked ("That is not the brain. You
  picked Documents. Pick the brain. Its name is CIRCUITPY, or starts with
  PROTO."), and Choose the Brain opens the picker again. Under it, small,
  an adult who knows the folder is the brain can press Use This Folder
  Anyway; it then stays the brain on that device until another is chosen.
  A folder that an iPad remembered before this check is forgotten when the
  editor opens, so the button says Connect Brain.
- A lesson that tells the learner how to know the brain says it as the
  pop-up does: its name is CIRCUITPY, or starts with PROTO.
- The note that says Sent has a second line, "Not the right brain? Press
  here.", and a press on it opens Choose the Brain Again. The pop-up for a
  send that failed has one button, Try Again, and Choose the Brain Again
  as a link under the line.
- In the iPad app the pop-ups say "this iPad" and describe the list of
  places that opens; in a browser they say "this computer". Safari and
  Firefox get "This Browser Cannot Send", which names the iPad app and
  Chrome or Edge on a computer.
- The button's words are as they were: Connect Brain, Send to Brain, Sent,
  Choose the Brain. Try Sending Again is now Try Again, and Choose a
  Different Drive is now Choose the Brain Again.

## The send event

After every press of Send to Brain the editor dispatches `proto-ide:send`
on `window` (README.md, "Events"). `src/classroom/sendWatch.ts` already
listens for it and stops reading toasts once it has heard one, so nothing
needs to change there. The event's detail and its reasons are unchanged; a
folder refused for not being a brain is not an event, and the press ends
as the pick after it does (`cancelled` when the learner gives up).

## Checked

On this branch with PROTO Learn's dev server at 1080 by 810, touch and an
iPad user agent, with the options above put in by a test harness (a
Playwright route that wraps `mountEditor`, no change to PROTO Learn's
source): on `forces-and-robots/first-program` slide 7 the Spin block opens
at 1.1, 24px from the folded toolbox and the canvas top, clear of the My
Answers tab; a tap 20px above, below, left or right of the power slot's
centre opens the pad; 500 power becomes 100 and 600000 seconds becomes 60,
each with a toast, and no `dialog` event fires; a block dragged from the
toolbox lands wholly on screen with the flyout folded; Clear asks and Undo
brings the program back; the Devices pop-up closes with Done and keeps a
name typed without leaving the field.

Still to try on a real iPad: that no keyboard opens for a number (the pad
focuses no text field), how the 44px tap areas feel next to each other
(a number just before a dropdown splits the space between them), and
dragging a block with a finger with the flyout folding after it.
