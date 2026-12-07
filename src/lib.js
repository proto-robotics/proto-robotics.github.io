/*
 * The editor as a library, for a site that renders it inside its own page
 * instead of in an iframe (PROTO Learn). Built by the second webpack config
 * into dist/lib/proto-ide.js and proto-ide.css, with the stylesheet scoped
 * to the editor's root element.
 *
 *   import { mountEditor, make, kit } from './proto-ide.js'
 *   const editor = await mountEditor(container, {
 *       libraries: [make],          // the default: the real robot's blocks
 *       toolbox: ['Motor', 'Time'], // or blocks: ['motorSpin', 'wait']
 *       maxBlocks: 4,
 *       chrome: 'lesson',           // a child's toolbar (or 'full')
 *       startScale: 1.1,
 *       fitOnLoad: true,
 *       simplified: true,           // the simplified menu (docs/lesson-mount.md)
 *       onChange: ({ code, blockTypes, state }) => {},
 *   })
 *   editor.setTask({ goal, markdown, requiredBlocks, hints, projectName })
 *   editor.load(state)
 *   // a simulator runs editor.tracedCode('sim.block(%1)'), and for each
 *   // marker it reaches, editor.highlight(id); editor.highlight(null) when done
 *
 * The editor has no blocks of its own: it is given libraries
 * (src/libraries/engine.js). `make` is the IDE's, the real robot's blocks; a host
 * writes its own with `kit` (a sandbox world's blocks, say) and passes
 * [make, itsWorld] (a world can also hide make blocks it cannot show). A library brings everything about its blocks: their
 * categories, icons and colors, device kinds, help, Python vocabulary,
 * lint rules and old names.
 */
import '../styles.css'
import './lib.css'

import { div } from 'ellipsi'

import { createEmbedEditor } from './builders/BuildEmbedContent'
import { whenEditorFontsReady } from './helpers/fontHelper'
import { watchPhoneLayout } from './helpers/phoneLayoutHelper'
import { setRoot } from './helpers/rootHelper'
import { setWidgetHost } from './helpers/blocklyHelper'
import { deviceCard } from './mods/deviceCard'
import { cleanDevice, deviceKinds } from './helpers/devicesHelper'
import { make } from './libraries/make/index'
import * as kit from './libraries/kit'
import {
    setBlockSet,
    splice,
    toolboxDeviceKinds,
    toolboxOf,
    usesDevices,
} from './libraries/engine'

export { make, kit, splice }
export { pythonGenerator } from 'blockly/python'
export { whenEditorFontsReady }

/** The IDE's own block set: the real robot's blocks. */
const DEFAULT_LIBRARIES = [make]

/** Block sets already spliced, by their list of libraries, so remounting is cheap. */
const sets = new Map()
const blockSetFor = (libraries) => {
    const key = libraries.map((library) => library.name).join('+')
    if (!sets.has(key)) {
        sets.set(key, splice(libraries))
    }
    return sets.get(key)
}

const nextFrame = () => new Promise((resolve) => requestAnimationFrame(resolve))

/**
 * Mounts the editor inside an element. With `view` it is a read-only
 * viewer of one program: no toolbar, task panel, toolbox or cheatsheet,
 * and any number of them can share a page. Without it, it is the full
 * editor, and a page should hold one.
 * @param {HTMLElement} container Gets the editor's root element appended;
 *     the root fills it, so the container decides the size.
 * @param {object} [options]
 * @param {object[]} [options.libraries] The block libraries, in order:
 *     [make] (the real robot) unless given.
 * @param {string[]} [options.toolbox] Category names to keep.
 * @param {string[]} [options.blocks] Block types to keep.
 * @param {number} [options.maxBlocks] Cap on blocks, with a counter.
 * @param {Record<string, number>} [options.maxInstances] Per-type caps.
 * @param {boolean} [options.view=false] Read-only viewer.
 * @param {boolean} [options.devices] Pin a Devices button to the bottom of
 *     the toolbox column: it opens the program's devices in a pop-up, where
 *     they are set up. On by itself for an editable editor whose toolbox
 *     offers blocks that use devices. A device counts in `blockTypes`
 *     under its kind.
 * @param {boolean} [options.issues=false] An Issues tab on the right that
 *     lists the program's problems (blank devices and the like). The
 *     blocks with one are marked either way.
 * @param {boolean} [options.send=true] The Send to Brain button: the host says
 *     whether the program is for the real robot (a sandbox's is not).
 * @param {boolean} [options.codePreview=false] Show the Python pane.
 * @param {boolean} [options.codeOpen=false] Start with the pane open.
 * @param {'full'|'lesson'} [options.chrome='full'] The controls around the
 *     blocks. `full` is the IDE's own: the project name, Send to Brain,
 *     Export, Import, Cheatsheet and Clear, and Disable and Note on the
 *     canvas. `lesson` is for a child in a lesson: Send to Brain first and
 *     largest (56px) with a line under it that says what a press does
 *     next ("First time: connect the brain"), Undo, and Clear, which asks
 *     first; the blocks-left count as grey text in the toolbar ("1 block
 *     left") instead of a pill on the canvas; no project name, Export,
 *     Import, Cheatsheet, Disable or Note; every number, dropdown and other
 *     tappable field 44 by 44px to tap at `startScale`; the toolbox's
 *     flyout folds after a block is dragged out of it (a tap on a category
 *     opens it again); and the Devices pop-up has a 56px Done button and
 *     asks before a device is removed. The Task tab, the toolbox, the
 *     Devices button and the zoom controls are the same in both.
 * @param {number} [options.startScale] The blocks' starting zoom: 0.65,
 *     the IDE's, unless given. The toolbox's flyout keeps its own.
 * @param {boolean} [options.fitOnLoad=false] After every `load()`, zoom
 *     (never past `startScale`) and scroll so the whole program sits in the
 *     free part of the canvas, 24px clear of the toolbox and its flyout,
 *     the pills and the tabs over the canvas (the host's own too), until
 *     the learner first touches the canvas. `fit()` does it on demand.
 * @param {boolean} [options.simplified=false] The simplified menu, for this
 *     editor (never for a viewer): no toolbox and no buttons on the canvas;
 *     the block categories in a column down the left, each opening a panel
 *     of its blocks; a tap on the canvas or on a block opens a ring of what
 *     can be done there (Add Block, Delete, Copy, Help...); View (zoom and
 *     fit) bottom right, and Devices bottom left. The toolbar is as
 *     `chrome` makes it. The caps (`maxBlocks`, `maxInstances`) and the
 *     toolbox (`toolbox`, `blocks`) hold in its panels as in the toolbox.
 * @param {(detail: {code: string, blockTypes: string[], state: object}) => void} [options.onChange]
 * @param {() => void} [options.onEscape] Escape pressed inside the editor.
 * @returns {Promise<{
 *   element: HTMLElement,
 *   setTask: (task: object) => void,
 *   load: (state: object|null) => void,
 *   clear: () => void,
 *   setCheatsheet: (open?: boolean) => void,
 *   highlight: (id: string|null) => void,
 *   tracedCode: (marker: string) => string,
 *   partBox: (blockId: string, name: string) => DOMRect|null,
 *   add: (state: object, clientX?: number, clientY?: number) => void,
 *   fit: () => boolean,
 *   destroy: () => void,
 * }>} The mounted editor, once the workspace exists. After every Send to
 *     Brain it dispatches `proto-ide:send` on the window (README.md). `add` puts a saved
 *     program's blocks into the workspace beside what is there (at a point
 *     on the screen, or under the existing blocks), and adds any of its
 *     devices the program does not have yet. `tracedCode(marker)` is the
 *     program with the marker before each block's code, `%1` standing for
 *     the block's id in quotes, for a simulator that reports which block
 *     is running; `highlight` lights up that block (and the blocks it sits
 *     inside), or none with null.
 */
export const mountEditor = async (
    container,
    {
        libraries = DEFAULT_LIBRARIES,
        toolbox,
        blocks,
        maxBlocks,
        maxInstances,
        view = false,
        devices,
        issues = false,
        send = true,
        codePreview = false,
        codeOpen = false,
        chrome = 'full',
        startScale,
        fitOnLoad = false,
        simplified = false,
        onChange,
        onEscape,
    } = {},
) => {
    // Blockly measures text as soon as a workspace is injected, so the font
    // must be loaded before the editor is built.
    await whenEditorFontsReady()
    // dropdowns and text inputs are positioned in page coordinates, so they
    // live on the page's body, not inside the editor's positioned root
    setWidgetHost(document.body)

    const set = blockSetFor(libraries)
    const root = div({ class: 'proto-ide' })
    if (!view) {
        // dialogs, the phone layout, the Devices pop-up and the cheatsheet
        // belong to the full editor, and work from its block set
        setRoot(root)
        setBlockSet(set)
    }

    const api = await createEmbedEditor(
        toolboxOf(set, { toolbox, blocks }),
        {
            mode: 'block',
            maxBlocks,
            maxInstances,
            codePreview,
            codeOpen,
            view,
            devices: devices ?? (!view && usesDevices(set, { toolbox, blocks })),
            issues,
            blockTypes: set.blockTypes,
            send,
            chrome: view ? 'full' : chrome,
            startScale,
            fitOnLoad,
            simplified: simplified && !view,
            // the Devices pop-up lists the kinds this toolbox offers
            devicesPopUp: { kinds: toolboxDeviceKinds(set, { toolbox, blocks }) },
        },
        { root, onChange, onEscape },
    )
    root.append(...api.elements)
    container.append(root)
    const stopPhoneLayout = view ? () => {} : watchPhoneLayout(root)

    // the workspace lays itself out on the first resize after it lands
    await nextFrame()
    await nextFrame()

    return {
        element: root,
        setTask: api.setTask,
        load: api.setState,
        clear: () => api.setState(null),
        setCheatsheet: api.setCheatsheet,
        highlight: api.highlight,
        partBox: api.partBox,
        tracedCode: api.getTracedCode,
        add: api.addBlocks,
        fit: api.fit,
        destroy: () => {
            stopPhoneLayout()
            api.dispose()
            root.remove()
        },
    }
}

/**
 * Puts one device's card on a host's page, on its own: the same card the
 * Devices pop-up shows ("fan is a drive motor on port 0 in
 * direction clockwise"), at the toolbox's size, so a lesson can show a
 * motor's setup without an editor. With `onChange` the port and direction
 * can be changed and the name typed; without it the card is read-only.
 * There is no remove or help button.
 * @param {HTMLElement} container Gets the card's root element appended.
 * @param {object} [options]
 * @param {{kind: string, name?: string}} options.device The device, with its
 *     kind's fields (a drive motor's port and direction).
 * @param {(device: object) => void} [options.onChange] The device, after a change.
 * @param {object[]} [options.devices] The program's other devices, for a
 *     kind made from them (a drivetrain's motors).
 * @param {object[]} [options.libraries] Where its kind comes from: [make] unless given.
 * @returns {Promise<{
 *   element: HTMLElement,
 *   set: (device: object) => void,
 *   destroy: () => void,
 * }>} `set` shows a changed device (from the host's own controls).
 */
export const mountDeviceCard = async (
    container,
    { device, onChange, devices = [], libraries = DEFAULT_LIBRARIES } = {},
) => {
    await whenEditorFontsReady()
    blockSetFor(libraries)
    if (!deviceKinds[device?.kind]) {
        throw new Error(`No library has a device kind ${device?.kind}`)
    }
    const root = div({ class: 'proto-ide proto-ide-card' })
    // a device saved in an older shape shows as it is now
    const clean = (shown) => ({ ...shown, ...cleanDevice(shown) })
    let current = clean(device)
    const draw = () =>
        root.replaceChildren(
            div(
                { class: 'toolbox-devices', role: 'list' },
                deviceCard(
                    current,
                    onChange
                        ? {
                              // eslint-disable-next-line no-unused-vars
                              onChange: ({ renamedFrom, ...patch }) => {
                                  current = { ...current, ...patch }
                                  draw()
                                  onChange({ ...current })
                              },
                          }
                        : {},
                    { devices },
                ),
            ),
        )
    draw()
    container.append(root)
    return {
        element: root,
        set: (changed) => {
            current = clean({ ...current, ...changed })
            draw()
        },
        destroy: () => root.remove(),
    }
}
