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

`src/lib.js` documents every option and what `mountEditor` returns.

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
