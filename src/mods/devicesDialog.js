/*
 * Devices and variables: what a program sets up at its top
 * (helpers/devicesHelper.js). One button, pinned to the bottom of the
 * toolbox column and drawn like a category tab, opens them in a pop-up: a
 * row per kind the editor's libraries offer (the make library's drive
 * motors, drivetrains and variables), each with a card per item
 * (deviceCard.js) and a tile that adds one. They live with the workspace;
 * the pop-up is a view of them, drawn again whenever they change.
 */

import * as Blockly from 'blockly'
import { button, div, on, p, tag } from 'ellipsi'

import { devicesIcon, helpIcon } from '../assets'
import { blockSet } from '../libraries/engine'
import { openCheatSheetDrawerEvent } from '../helpers/cheatSheetDrawerHelper'
import {
    deviceKinds,
    getDevices,
    removeDevice,
    setDevices,
    watchDevices,
    renameMotor,
} from '../helpers/devicesHelper'
import {
    closeOnClickOutside,
    closePopUpEvent,
    PopUp,
} from '../helpers/popUpHelper'
import { getRoot } from '../helpers/rootHelper'
import { deviceCard } from './deviceCard'
import { fillBlankDevices, renameDeviceInBlocks } from './deviceField'

/** The type of a change to the devices, in Blockly's undo history. */
const DEVICES_CHANGE = 'proto_devices_change'

/**
 * A change to a program's devices (one added, renamed, set up or removed)
 * as a step in Blockly's own undo history: Undo and Redo, the toolbar's
 * and the Devices pop-up's, take it back and bring it back. A rename's
 * blocks that follow the new name are in the same step (its group).
 */
class DevicesChange extends Blockly.Events.Abstract {
    constructor(workspace, before, after) {
        super()
        this.type = DEVICES_CHANGE
        this.isBlank = !workspace
        this.workspaceId = workspace?.id
        this.before = before
        this.after = after
    }

    isNull() {
        return JSON.stringify(this.before) === JSON.stringify(this.after)
    }

    toJson() {
        return { ...super.toJson(), before: this.before, after: this.after }
    }

    run(forward) {
        const workspace = Blockly.common.getWorkspaceById(this.workspaceId)
        if (workspace) setDevices(workspace, forward ? this.after : this.before)
    }
}

/** The last step in an undo (or redo) list: its events, by their group. */
const lastStep = (stack) => {
    const last = stack[stack.length - 1]
    if (!last) return []
    if (!last.group) return [last]
    const step = []
    for (let i = stack.length - 1; i >= 0 && stack[i].group === last.group; i--) step.push(stack[i])
    return step
}
/** Whether a list's last step changed the devices. */
const devicesStep = (stack) => lastStep(stack).some((event) => event.type === DEVICES_CHANGE)

/**
 * Runs a change to the devices (and the blocks that follow it) as one
 * undo step.
 */
const asOneStep = (change) => {
    const outer = Blockly.Events.getGroup()
    if (!outer) Blockly.Events.setGroup(true)
    try {
        change()
    } finally {
        if (!outer) Blockly.Events.setGroup(false)
    }
}

/**
 * The kinds the editor's libraries offer, devices first and then
 * variables, each group in its libraries' order.
 * @returns {string[]}
 */
const offeredKinds = () => {
    const kinds = Object.entries(blockSet().deviceKinds)
    return [
        ...kinds.filter(([, kind]) => kind.group !== 'variables'),
        ...kinds.filter(([, kind]) => kind.group === 'variables'),
    ].map(([name]) => name)
}

/**
 * @param {object[]} devices
 * @param {string[]} kinds The kinds to count.
 * @returns {string} How many of each kind: "2 drive motors, 1 drivetrain".
 */
const devicesSummary = (devices, kinds) =>
    kinds
        .map((kindName) => {
            const n = devices.filter((d) => d.kind === kindName).length
            const label = deviceKinds[kindName].label
            return n ? `${n} ${label}${n === 1 ? '' : 's'}` : ''
        })
        .filter(Boolean)
        .join(', ')

/**
 * The devices (or variables) of a workspace, editable: a row per kind, each
 * a picture and a grid of cards with an add tile. Draws itself again when
 * they change, from here or from a program loading.
 * @param {object} workspace The program's workspace.
 * @param {object} [options]
 * @param {string[]} [options.kinds] The kinds to show, a row each.
 * @param {string} [options.intro] The line above the rows.
 * @param {(entryName: string) => void} [options.onHelp] A kind's Help
 *     button was pressed, for the cheatsheet entry of this name.
 * @param {boolean} [options.confirmRemove=false] A card's remove button
 *     sits in its corner and asks first (deviceCard.js).
 * @returns {{element: HTMLElement, destroy: () => void}}
 */
const devicesEditor = (
    workspace,
    {
        kinds = offeredKinds(),
        intro = 'Devices are set up at the start of your program, so your blocks can use them by name.',
        onHelp,
        confirmRemove = false,
    } = {},
) => {
    const devices = () => getDevices(workspace)
    /** Sets the devices, as a step Undo takes back. */
    const update = (list) => {
        const before = devices()
        setDevices(workspace, list)
        Blockly.Events.fire(new DevicesChange(workspace, before, devices()))
    }

    const card = (device, index) => {
        const kind = deviceKinds[device.kind]
        return deviceCard(
            device,
            {
                onChange: ({ renamedFrom, ...patch }) => asOneStep(() => {
                    const changed = devices().map((other, i) =>
                        i === index ? { ...other, ...patch } : other,
                    )
                    // a device made from a renamed one (a drivetrain from
                    // its motors) follows the new name
                    update(
                        renamedFrom !== undefined
                            ? renameMotor(changed, renamedFrom, patch.name)
                            : changed,
                    )
                    // the blocks using it follow its new name
                    if (renamedFrom !== undefined) {
                        renameDeviceInBlocks(workspace, renamedFrom, patch.name)
                    }
                }),
                onRemove: () => asOneStep(() => {
                    const list = devices()
                    const gone = list[index]?.name
                    // what used it is left blank, to be picked again
                    // (unless another one has its name)
                    const blank = !list.some(
                        (other, i) => i !== index && other.name === gone,
                    )
                    update(removeDevice(list, index))
                    if (blank) {
                        renameDeviceInBlocks(workspace, gone, '')
                    }
                }),
            },
            { devices: devices(), confirmRemove },
        )
    }

    // One row per kind: its picture and name on the left, and on the right
    // a box of its cards that fills left to right and wraps into a grid,
    // ending in a tile that adds another.
    const rows = kinds.map((kindName) => {
        const kind = deviceKinds[kindName]
        const Box = div({ class: 'devices-row-box', role: 'list' })
        const Add = button(
            { type: 'button', class: 'devices-add-tile' },
            tag(
                'span',
                { class: 'devices-add-plus', 'aria-hidden': 'true' },
                '+',
            ),
            tag('span', `Add ${kind.label}`),
            on('click', () =>
                asOneStep(() => {
                    const list = devices()
                    const named = (all) =>
                        all.filter((d) => d.kind === kindName && d.name)
                    const first = !named(list).length
                    update([...list, kind.fresh(list)])
                    // the first of its kind: the blocks left blank for
                    // want of one go on it
                    if (first) {
                        fillBlankDevices(workspace, kindName, named(devices())[0]?.name)
                    }
                }),
            ),
        )
        const picture = kind.picture
        const Row = div(
            { class: 'devices-row' },
            div(
                { class: 'devices-row-head' },
                picture &&
                    tag('img', {
                        src: picture,
                        alt: '',
                        class: `devices-row-picture devices-row-picture-${kindName}`,
                    }),
                tag('span', { class: 'devices-row-name' }, `${kind.label}s`),
                // what this kind is and how to set one up, in the cheatsheet
                onHelp &&
                    button(
                        { type: 'button', class: 'devices-row-help', 'aria-label': `Help with ${kind.label}s` },
                        tag('img', { src: helpIcon, alt: '' }),
                        tag('span', 'Help'),
                        on('click', () => onHelp(kind.help)),
                    ),
            ),
            Box,
        )
        return { kindName, Box, Add, Row }
    })

    const draw = () => {
        const list = devices()
        for (const { kindName, Box, Add } of rows) {
            Box.replaceChildren(
                ...list
                    .map((device, index) => ({ device, index }))
                    .filter(({ device }) => device.kind === kindName)
                    .map(({ device, index }) => card(device, index)),
                Add,
            )
        }
    }

    const element = div(
        { class: 'toolbox-devices devices-editor' },
        p({ class: 'toolbox-devices-empty' }, intro),
        ...rows.map(({ Row }) => Row),
    )

    draw()
    const stop = watchDevices((changed) => {
        if (changed === workspace) {
            draw()
        }
    })
    return { element, destroy: stop }
}

/**
 * A button that opens some kinds in a pop-up, and closes it again on a
 * second press or a click outside it. It shows how many there are.
 * @param {() => object|null} getWorkspace The program's workspace now (the
 *     workspace is rebuilt when the layout changes).
 * @param {object} options
 * @param {string} options.title The button's word and the pop-up's heading.
 * @param {string[]|((workspace: object) => string[])} options.kinds The
 *     kinds it shows.
 * @param {string|((workspace: object) => string)} options.intro The
 *     pop-up's first line.
 * @param {boolean} [options.done=false] A Done button at the bottom.
 * @param {boolean} [options.confirmRemove=false] Cards ask before removing.
 * @param {string} options.className The button's class.
 * @param {string|null} options.icon The button's picture.
 * @returns {{element: HTMLButtonElement, show: () => void, destroy: () => void}}
 */
const listButton = (
    getWorkspace,
    {
        title,
        label = title,
        heading = title,
        kinds,
        intro,
        className,
        icons,
        done = false,
        confirmRemove = false,
    },
) => {
    const Count = tag('span', { class: 'devices-button-count' })

    // the open pop-up, if any: the button closes it again
    let Dialog = null
    const close = () => Dialog?.dispatchEvent(new Event(closePopUpEvent))

    const open = () => {
        if (Dialog) {
            close()
            return
        }
        const workspace = getWorkspace()
        if (!workspace) {
            return
        }
        const editor = devicesEditor(workspace, {
            kinds: typeof kinds === 'function' ? kinds(workspace) : kinds,
            intro: typeof intro === 'function' ? intro(workspace) : intro,
            confirmRemove,
            // the cheatsheet opens beside the editor, so the pop-up closes first
            onHelp: (blockName) => {
                close()
                document.dispatchEvent(
                    new CustomEvent(openCheatSheetDrawerEvent, {
                        detail: { blockName },
                    }),
                )
            },
        })
        // a big Done at the bottom right, beside the close button's x: the
        // pop-up keeps every change as it is made, so both just close it
        const DoneButton = done
            ? button(
                  { type: 'button', class: 'devices-done' },
                  'Done',
                  on('click', close),
              )
            : null
        // Undo and Redo of the changes made here (only a change to the
        // devices: a block's change is the toolbar's to undo), and a word
        // that they are saved as they are made: there is no Save to press
        const historyButton = (label, symbol, redo) =>
            button(
                { type: 'button', class: 'devices-history-button', title: label, 'aria-label': label },
                tag('span', { class: 'devices-history-symbol', 'aria-hidden': 'true' }, symbol),
                tag('span', label),
                on('click', () => {
                    workspace.undo(redo)
                    updateHistory()
                }),
            )
        const UndoButton = historyButton('Undo', '↶', false)
        const RedoButton = historyButton('Redo', '↷', true)
        const updateHistory = () => {
            UndoButton.disabled = !devicesStep(workspace.getUndoStack())
            RedoButton.disabled = !devicesStep(workspace.getRedoStack())
        }
        // (after the change is in the history, which is a moment later)
        // (and when an undo puts devices back, which is no Blockly event)
        const onWorkspaceChange = () => requestAnimationFrame(updateHistory)
        workspace.addChangeListener(onWorkspaceChange)
        const stopWatching = watchDevices(onWorkspaceChange)
        updateHistory()
        Dialog = PopUp(
            div(
                { class: 'devices-dialog-head' },
                tag('h2', { class: 'devices-dialog-title' }, heading),
                div(
                    { class: 'devices-history' },
                    UndoButton,
                    RedoButton,
                    tag('span', { class: 'devices-saved' }, '✓ Changes save as you make them'),
                ),
            ),
            editor.element,
            DoneButton && div({ class: 'devices-done-row' }, DoneButton),
        )
        Dialog.classList.add('devices-dialog')
        const open = Dialog
        // A name is taken when its field is left; closing the pop-up
        // straight from the field (Done, the x, Escape, a tap outside)
        // must not lose it.
        const keepTypedNames = () => {
            for (const input of open.querySelectorAll('.toolbox-device-head input')) {
                input.dispatchEvent(new Event('change'))
            }
        }
        Dialog.addEventListener(closePopUpEvent, keepTypedNames, { capture: true })
        Dialog.addEventListener('cancel', keepTypedNames)
        Dialog.addEventListener('close', () => {
            keepTypedNames()
            workspace.removeChangeListener(onWorkspaceChange)
            stopWatching()
            editor.destroy()
            Dialog = null
        })
        // a click outside the pop-up (the button's too) closes it
        closeOnClickOutside(Dialog)
        getRoot().appendChild(Dialog)
    }

    // its icons overlap into one picture (styles.css)
    const pictures = icons.filter(Boolean)
    const Button = button(
        { type: 'button', class: className, 'aria-haspopup': 'dialog' },
        pictures.length &&
            tag(
                'span',
                { class: 'devices-button-icons', 'aria-hidden': 'true' },
                ...pictures.map((src) =>
                    tag('img', { src, alt: '', class: 'devices-button-icon' }),
                ),
            ),
        tag('span', { class: 'devices-button-label' }, label),
        Count,
        on('click', open),
    )

    const count = () => {
        const workspace = getWorkspace()
        const counted = workspace && typeof kinds === 'function' ? kinds(workspace) : kinds
        const list = workspace
            ? getDevices(workspace).filter((d) => counted.includes(d.kind))
            : []
        Count.textContent = list.length ? String(list.length) : ''
        Count.hidden = list.length === 0
        Button.setAttribute(
            'aria-label',
            list.length
                ? `${title}: ${devicesSummary(list, counted)}`
                : `${title}: none yet`,
        )
    }
    count()
    const stop = watchDevices(count)
    return {
        element: Button,
        /** Opens the pop-up, if it is not open. */
        show: () => {
            if (!Dialog) {
                open()
            }
        },
        destroy: stop,
    }
}

/** The pop-up's first line when it offers variables. */
const INTRO_WITH_VARIABLES =
    'Devices and variables are set up at the start of your program, so your blocks can use them by name. A variable is a number your program remembers; it starts at its value, and Set and Change blocks change it.'
/** ...and when it offers devices only: one sentence. */
const INTRO_DEVICES =
    'Devices are set up at the start of your program, so your blocks can use them by name.'

/**
 * The kinds the pop-up shows: those the editor's toolbox offers (all of
 * them unless `toolboxKinds` narrows it), and any other kind the program
 * already has a device of, so nothing in it is out of reach.
 * @param {object} workspace
 * @param {string[]|null} toolboxKinds
 * @returns {string[]} In the order offeredKinds() gives.
 */
export const shownKinds = (workspace, toolboxKinds) => {
    const all = offeredKinds()
    if (!toolboxKinds) {
        return all
    }
    const had = new Set(getDevices(workspace).map((device) => device.kind))
    return all.filter((kind) => toolboxKinds.includes(kind) || had.has(kind))
}

/**
 * The Devices button, for the bottom of the toolbox column, as wide as the
 * column. It shows how many devices and variables there are and opens them
 * in one pop-up.
 * @param {() => object|null} getWorkspace The program's workspace now.
 * @param {object} [options]
 * @param {string[]|null} [options.kinds] The device kinds the editor's
 *     toolbox offers (engine.js, toolboxDeviceKinds); the pop-up lists only
 *     these, and kinds the program already has. All of the libraries'
 *     kinds unless given.
 * @param {boolean} [options.done=false] A big Done button at the bottom.
 * @param {boolean} [options.confirmRemove=false] Each card's remove button
 *     in its corner, asking first.
 * @returns {{element: HTMLElement, show: () => void, destroy: () => void}}
 */
export const devicesButton = (
    getWorkspace,
    { kinds: toolboxKinds = null, done = false, confirmRemove = false } = {},
) => {
    const kinds = (workspace) => shownKinds(workspace, toolboxKinds)
    const list = listButton(getWorkspace, {
        title: 'Devices and Variables',
        // two short lines, to fit the toolbox column
        label: 'Devices &\nVariables',
        kinds,
        // the variables sentence only where there are variables
        intro: (workspace) =>
            kinds(workspace).some((kind) => deviceKinds[kind]?.group === 'variables')
                ? INTRO_WITH_VARIABLES
                : INTRO_DEVICES,
        done,
        confirmRemove,
        className: 'devices-button',
        // the editor's devices picture, and the picture of the libraries'
        // variables when they have them
        icons: [
            devicesIcon,
            Object.values(blockSet().deviceKinds).find((kind) => kind.group === 'variables')?.picture,
        ],
    })
    const Button = list.element

    // as wide as the toolbox column, which is as wide as its widest tab;
    // the workspace (and its toolbox) is rebuilt when the layout changes
    let watched = null
    const sizer = new ResizeObserver(() => fit())
    const fit = () => {
        const toolbox = getWorkspace()?.getToolbox?.()
        const column = toolbox?.HtmlDiv ?? null
        if (column !== watched) {
            sizer.disconnect()
            if (column) {
                sizer.observe(column)
            }
            watched = column
        }
        const width = column?.offsetWidth
        if (width) {
            Button.style.setProperty('--toolbox-width', `${width}px`)
        }
    }
    const frame = requestAnimationFrame(fit)
    window.addEventListener('resize', fit)

    return {
        element: Button,
        show: list.show,
        destroy: () => {
            list.destroy()
            cancelAnimationFrame(frame)
            window.removeEventListener('resize', fit)
            sizer.disconnect()
        },
    }
}
