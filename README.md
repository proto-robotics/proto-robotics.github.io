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

## Send to Brain

The button is `src/builders/buildBrainButton.js`; finding, remembering and
writing to the drive is `src/helpers/brainHelper.js` (the browser's folder
access in Chrome and Edge, the BrainFolder plugin in the apps).

- **Which folder is a brain.** A brain's drive carries the label the build
  of CircuitPython that first made it gave it: `CIRCUITPY` from the stock
  build, one that starts with `PROTO` (`PROTOBRAIN`, `PROTO_BRAIN_V0305`)
  from PROTO's. The name of the picked folder is all the editor can see of
  it, so a folder is a brain when its name starts with one of the names in
  `BRAIN_NAMES` (`brainHelper.js`), in any case. That list is the one place
  the names are kept: the check (`isBrainName`) and the sentence the
  pop-ups say (`brainNameWords`: "Its name is CIRCUITPY, or starts with
  PROTO.") are both made from it, and no pop-up gives one label as the
  brain's. A folder with no name to go by (the root of a drive letter,
  which a browser on Windows can report as a lone backslash, or only a
  drive's serial number such as `1A2B-3C4D`, which Android gives for the
  root of a USB drive) is not refused, since nothing says it is not the
  brain.
- **Only a brain, in a lesson and in the apps.** In the lesson chrome and in
  the iOS and Android apps, a folder that is not a brain is refused as it is
  picked: the pop-up says so, names the folder, and keeps its Choose the
  Brain button, so the picker opens again. A folder remembered from before
  this check is forgotten when the editor opens, and the button says
  Connect Brain. The full IDE in a browser on a computer still writes to
  any folder that is picked, and says "Saved to a folder", not "Sent".
- **A way through, for an adult.** A brain whose drive has a name nobody
  expected must not leave a class stuck. Under the refusal, small, is "For
  an adult: sure that Documents is the brain? Use This Folder Anyway"
  (`takeRefusedFolder`). The folder is then remembered and counts as the
  brain on that device (its name is kept in localStorage under
  `proto-brain-anyway`), so it is sent to, called Sent, and not forgotten
  when the editor opens again. It stops counting when another folder is
  picked with Choose the Brain Again. It is only ever offered after a
  refusal, so a child who picks Downloads is still told it is not the brain
  first.
- **Sent** is said, on the button and in the note, only of a brain.
- **Choosing the drive again.** Every press ends in a way to do it: the
  note that says Sent ("Not the right brain? Press here.") and every pop-up
  that says a send failed ("Choose the Brain Again", under the line). Both
  open the pop-up that connects the brain, and the program goes to the
  drive picked there. In a browser a refused pick leaves the drive
  remembered before; in the apps the plugin remembers a folder as it is
  picked, so after a refused pick none is remembered (the refused folder
  is forgotten when the pop-up closes, unless it was taken anyway).
- **The words** name what the editor runs on (`brainDevice`: this iPad,
  this iPhone, this tablet, this phone, this computer) and are written for a
  child who reads at about grade 3: the first-time pop-up is three steps
  and Choose the Brain; a failed send is the two things to check (the
  cable, the switch) and Try Again. A browser that cannot write to a drive
  says what can (the iPad app, or Chrome or Edge on a computer), and
  points to Export only where the toolbar has it.

The tests are `tests/brainHelper.test.js` (both providers against
stand-ins) and `tests/brainButton.test.js`.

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
| `{ ok: false, reason: 'cancelled' }` | The learner closed the connect pop-up or the drive picker (also after a folder was refused for not being a brain: a refusal is not an event of its own), or pressed Go Back when asked to send a program with warnings. |
| `{ ok: false, reason: 'other' }` | Nothing was tried: the program has a block that cannot run on the brain, or an error (the Issues list's: Fix the errors first), or this browser cannot write to a drive. |

In the full IDE on a computer a folder that is not a brain is still written
to, and the event is `{ ok: true, brain }` with that folder's name, as it
always was; a host that counts brains checks the name.

The event is dispatched before the editor's own toast. The embed page
(`?embed`, in an iframe) also posts it to its parent as
`{ type: 'proto-ide:send', ...detail }`. The code is
`src/builders/buildBrainButton.js` (`sendEvent`, `sendReason`); the tests
are `tests/sendEvent.test.js`.
