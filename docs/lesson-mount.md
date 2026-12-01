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

## The send event

After every press of Send to Brain the editor dispatches `proto-ide:send`
on `window` (README.md, "Events"). `src/classroom/sendWatch.ts` already
listens for it and stops reading toasts once it has heard one, so nothing
needs to change there.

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
