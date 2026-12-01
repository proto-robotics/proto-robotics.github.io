# PROTO Code

The block and line coding editor for the PROTO Robotics kit:
[code.protorobotics.org](https://code.protorobotics.org). Learners build a
program from blocks (or write it in Python), and Send to Brain writes it onto
the robot's brain, which shows up as a USB drive.

## Working on it

```sh
npm install
npm start          # the site on http://localhost:5501
npm test           # the unit tests (vitest, in jsdom)
npm run build      # dist/ (the site) and dist/lib/ (the library)
```

`webpack.config.cjs` has two builds: `site` (the page at
code.protorobotics.org, `src/main.js`) and `lib` (the editor as a library,
`src/lib.js`), which a host site renders inside its own page. PROTO Learn
builds the library with

```sh
npm run build -- --mode production --config-name lib
```

and serves `dist/lib/` (`proto-ide.js`, `proto-ide.css` and their assets,
Blockly's sounds and sprites included, so nothing comes from a CDN). The
library's stylesheet is scoped to the editor's root element (`.proto-ide`)
by a PostCSS step in the same config.

## The library

```js
import { mountEditor, make, kit } from './proto-ide.js'
const editor = await mountEditor(container, { toolbox: ['Motor', 'Time'] })
```

`src/lib.js` documents every option and what `mountEditor` returns. Three
options shape the editor for a child in a lesson; all are off by default,
so a mount without them is the IDE as it always was:

| option | default | what it does |
|---|---|---|
| `chrome` | `'full'` | `'lesson'`: the toolbar holds Send to Brain first and largest (56px) with a line under it that says what a press does next ("First time: connect the brain"), Undo, and Clear (which asks first), with the blocks-left count as grey text ("1 block left"). No project name, Export, Import, Cheatsheet, Disable or Note. Every number, dropdown and other tappable field gets a 44 by 44px place to tap at `startScale`; the toolbox's flyout folds after a block is dragged out of it; the Devices pop-up has a Done button and asks before removing a device. |
| `startScale` | `0.65` | The blocks' starting zoom. The toolbox's flyout keeps its own. |
| `fitOnLoad` | `false` | After every `load()`, zoom (never past `startScale`) and scroll so the whole program sits in the free part of the canvas, 24px clear of the toolbox, its flyout, and whatever is over the canvas (pills, drawer tabs, the host's own tabs). In the lesson chrome a program that does not fit beside the open flyout folds it first. `editor.fit()` does the same on demand. |

`docs/lesson-mount.md` has the options PROTO Learn should pass.

### Numbers

A tap on any number on a block opens the editor's number pad
(`src/mods/numberPad.js`), on every device, titled with what the number is
and its range ("Power, 0 to 100"); Done clamps into the range with a toast
("Power goes up to 100, so it is 100"). Ranges belong to a block library's
number slots: `kit.num(name, default, min, max, step)`, or
`kit.num(name, default, range)` with a range object (`kit.ranges.power`,
`.seconds`, `.degrees`, `.times`) or a function of the block (`kit.byUnit`).

## Events

### `proto-ide:send`

After every press of Send to Brain, in the full IDE and in the library, the
editor dispatches a `CustomEvent` named `proto-ide:send` on `window`, so a
host can record whether sends work without reading the editor's toasts:

```js
window.addEventListener('proto-ide:send', (event) => {
    const { ok, brain, reason } = event.detail
})
```

`detail` is one of:

| detail | when |
|---|---|
| `{ ok: true, brain: 'PROTO_BRAIN_V0305' }` | The program was written to the brain. `brain` is the drive's name; it is left out when the drive has none. |
| `{ ok: false, reason: 'no_brain' }` | The remembered drive is not plugged in. |
| `{ ok: false, reason: 'not_allowed' }` | The browser or the app was not allowed to write to the drive. |
| `{ ok: false, reason: 'write_failed' }` | Writing the files failed in some other way. |
| `{ ok: false, reason: 'cancelled' }` | The learner closed the connect pop-up or the drive picker. |
| `{ ok: false, reason: 'other' }` | Nothing was tried: the program has a block that cannot run on the brain, or this browser cannot write to a drive. |

The event is dispatched before the editor's own toast. The embed page
(`?embed`, in an iframe) also posts it to its parent as
`{ type: 'proto-ide:send', ...detail }`. The code is
`src/builders/buildBrainButton.js` (`sendEvent`, `sendReason`); the tests
are `tests/sendEvent.test.js`.
