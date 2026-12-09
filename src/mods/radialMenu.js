/*
 * The simplified menu's canvas: no toolbox, no block list. A click on the
 * empty canvas, or on a block, opens a round menu where it was clicked:
 *
 *   wrench  other changes: undo, redo, tidy up, a note; for a block,
 *           copy, turn off or on, delete.
 *   plus    the categories, in a ring. A category opens the block wheel
 *           on it.
 *
 * The block wheel lies over the canvas:
 *
 *   tabs     across the top, one per category. The open one is a pill
 *            with its name, with a dot per page under it. Back, top left,
 *            goes back to the categories.
 *   wheel    in the middle, eight wedges, one block in each, as big as
 *            fits to read. Over it, the block under the pointer at full
 *            size. A click puts the block where the canvas was clicked; a
 *            drag takes it out like from the toolbox.
 *   sides    the page before and the page after, as small wheels: a
 *            category with more than eight blocks runs on to a second
 *            page, and past the last page comes the next category.
 *
 * On a block, only blocks that fit it are offered (in a slot, inside it,
 * or after it, where a dragged block would show its ghost), and the block
 * goes there. A ripple shows where the canvas was clicked; a ring pulses
 * around a clicked block. Only while the page has the `simplified` class
 * (see BuildPageContent.js).
 */

import * as Blockly from 'blockly'
import { Order, pythonGenerator } from 'blockly/python'

import { blockEntries, categoryLooks, loopBlockTypes, stepBlockTypes } from '../libraries/engine'
import { clipboardStacks, copyToClipboard, removeFromClipboard } from '../helpers/clipboardHelper'
import { openCheatSheetDrawerEvent } from '../helpers/cheatSheetDrawerHelper'
import { showToast } from '../helpers/toastHelper'
import { closeOnClickOutside, closePopUpEvent, PopUp } from '../helpers/popUpHelper'
import { getRoot } from '../helpers/rootHelper'
import { toggleBlockDisabled } from './clickModes'
import { dragLocks } from './mods'
import { addNote, addNoteBy, linkNote, noteLinked, unlinkNote } from './notes'
import { insideLoop } from './stepBlocks'
import { blockBoxes, dropMove, planLayout } from './stackLayout'
import { setNumberPadKey, usesNumberPad } from './numberPad'
import { cornerMosaicsIn } from '../helpers/mosaicHelper'

// ---- icons (Lucide, ISC licence: lucide.dev) --------------------------------

const LUCIDE = {
    wrench: '<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/>',
    plus: '<path d="M5 12h14"/><path d="M12 5v14"/>',
    x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
    back: '<path d="m12 19-7-7 7-7"/><path d="M19 12H5"/>',
    left: '<path d="m15 18-6-6 6-6"/>',
    up: '<path d="m18 15-6-6-6 6"/>',
    down: '<path d="m6 9 6 6 6-6"/>',
    right: '<path d="m9 18 6-6-6-6"/>',
    undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 5.5 5.5a5.5 5.5 0 0 1-5.5 5.5H11"/>',
    redo: '<path d="m15 14 5-5-5-5"/><path d="M20 9H9.5A5.5 5.5 0 0 0 4 14.5A5.5 5.5 0 0 0 9.5 20H13"/>',
    tidy: '<rect width="7" height="7" x="3" y="3" rx="1"/><rect width="7" height="7" x="14" y="3" rx="1"/><rect width="7" height="7" x="14" y="14" rx="1"/><rect width="7" height="7" x="3" y="14" rx="1"/>',
    note: '<path d="M16 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V8Z"/><path d="M15 3v4a2 2 0 0 0 2 2h4"/>',
    puzzle: '<path d="M15.39 4.39a1 1 0 0 0 1.68-.474 2.5 2.5 0 1 1 3.014 3.015 1 1 0 0 0-.474 1.68l1.683 1.682a2.414 2.414 0 0 1 0 3.414L19.61 15.39a1 1 0 0 1-1.68-.474 2.5 2.5 0 1 0-3.014 3.015 1 1 0 0 1 .474 1.68l-1.683 1.682a2.414 2.414 0 0 1-3.414 0L8.61 19.61a1 1 0 0 0-1.68.474 2.5 2.5 0 1 1-3.014-3.015 1 1 0 0 0 .474-1.68l-1.683-1.682a2.414 2.414 0 0 1 0-3.414L4.39 8.61a1 1 0 0 1 1.68.474 2.5 2.5 0 1 0 3.014-3.015 1 1 0 0 1-.474-1.68l1.683-1.682a2.414 2.414 0 0 1 3.414 0z"/>',
    link: '<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>',
    pencil: '<path d="M21.17 6.81a1 1 0 0 0-3.99-3.99L3.84 16.17a2 2 0 0 0-.5.83l-1.32 4.35a.5.5 0 0 0 .62.62l4.35-1.32a2 2 0 0 0 .83-.5z"/><path d="m15 5 4 4"/>',
    unlink: '<path d="m18.84 12.25 1.72-1.71h-.02a5.004 5.004 0 0 0-.12-7.07 5.006 5.006 0 0 0-6.95 0l-1.72 1.71"/><path d="m5.17 11.75-1.71 1.71a5.004 5.004 0 0 0 .12 7.07 5.006 5.006 0 0 0 6.95 0l1.71-1.71"/><line x1="8" x2="8" y1="2" y2="5"/><line x1="2" x2="5" y1="8" y2="8"/><line x1="16" x2="16" y1="19" y2="22"/><line x1="19" x2="22" y1="16" y2="16"/>',
    collapse: '<path d="m7 20 5-5 5 5"/><path d="m7 4 5 5 5-5"/>',
    expand: '<path d="m7 15 5 5 5-5"/><path d="m7 9 5-5 5 5"/>',
    inputs: '<path d="M8 3 4 7l4 4"/><path d="M4 7h16"/><path d="m16 21 4-4-4-4"/><path d="M20 17H4"/>',
    selectAll: '<path d="M5 3a2 2 0 0 0-2 2"/><path d="M19 3a2 2 0 0 1 2 2"/><path d="M21 19a2 2 0 0 1-2 2"/><path d="M5 21a2 2 0 0 1-2-2"/><path d="M9 3h1"/><path d="M9 21h1"/><path d="M14 3h1"/><path d="M14 21h1"/><path d="M3 9v1"/><path d="M21 9v1"/><path d="M3 14v1"/><path d="M21 14v1"/><rect width="8" height="8" x="8" y="8" rx="1"/>',
    insert: '<path d="M11 12H3"/><path d="M16 6H3"/><path d="M16 18H3"/><path d="M18 9v6"/><path d="M21 12h-6"/>',
    above: '<path d="M5 3h14"/><path d="m18 13-6-6-6 6"/><path d="M12 7v14"/>',
    below: '<path d="M12 17V3"/><path d="m6 11 6 6 6-6"/><path d="M19 21H5"/>',
    more: '<circle cx="12" cy="12" r="1.5"/><circle cx="19" cy="12" r="1.5"/><circle cx="5" cy="12" r="1.5"/>',
    cpu: '<rect width="16" height="16" x="4" y="4" rx="2"/><rect width="6" height="6" x="9" y="9" rx="1"/><path d="M15 2v2"/><path d="M15 20v2"/><path d="M2 15h2"/><path d="M2 9h2"/><path d="M20 15h2"/><path d="M20 9h2"/><path d="M9 2v2"/><path d="M9 20v2"/>',
    zoomIn: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/><path d="M11 8v6"/><path d="M8 11h6"/>',
    zoomOut: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/><path d="M8 11h6"/>',
    fit: '<path d="M8 3H5a2 2 0 0 0-2 2v3"/><path d="M21 8V5a2 2 0 0 0-2-2h-3"/><path d="M3 16v3a2 2 0 0 0 2 2h3"/><path d="M16 21h3a2 2 0 0 0 2-2v-3"/>',
    map: '<path d="M14.106 5.553a2 2 0 0 0 1.788 0l3.659-1.83A1 1 0 0 1 21 4.619v12.764a1 1 0 0 1-.553.894l-4.553 2.277a2 2 0 0 1-1.788 0l-4.212-2.106a2 2 0 0 0-1.788 0l-3.659 1.83A1 1 0 0 1 3 19.381V6.618a1 1 0 0 1 .553-.894l4.553-2.277a2 2 0 0 1 1.788 0z"/><path d="M15 5.764v15"/><path d="M9 3.236v15"/>',
    // the View button: a round menu (a ring in seven wedges, as the block ring has) with an eye in it
    view: '<path stroke-width="3.4" stroke-linecap="butt" d="M9.34 3.93A8.5 8.5 0 0 1 14.66 3.93M16.66 4.89A8.5 8.5 0 0 1 19.97 9.04M20.46 11.21A8.5 8.5 0 0 1 19.28 16.39M17.9 18.12A8.5 8.5 0 0 1 13.11 20.43M10.89 20.43A8.5 8.5 0 0 1 6.1 18.12M4.72 16.39A8.5 8.5 0 0 1 3.54 11.21M4.03 9.04A8.5 8.5 0 0 1 7.34 4.89"/><path stroke-width="1.6" d="M8 12Q12 8.4 16 12 12 15.6 8 12Z"/><circle cx="12" cy="12" r="1.3" fill="currentColor" stroke="none"/>',
    eye: '<path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0"/><circle cx="12" cy="12" r="3"/>',
    help: '<circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/><path d="M12 17h.01"/>',
    clipboard: '<rect width="8" height="4" x="8" y="2" rx="1" ry="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/>',
    select: '<path d="M5 3a2 2 0 0 0-2 2"/><path d="M19 3a2 2 0 0 1 2 2"/><path d="M21 19a2 2 0 0 1-2 2"/><path d="M5 21a2 2 0 0 1-2-2"/><path d="M9 3h1"/><path d="M9 21h1"/><path d="M14 3h1"/><path d="M14 21h1"/><path d="M3 9v1"/><path d="M21 9v1"/><path d="M3 14v1"/><path d="M21 14v1"/>',
    save: '<path d="M15.2 3a2 2 0 0 1 1.4.6l3.8 3.8a2 2 0 0 1 .6 1.4V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z"/><path d="M17 21v-7a1 1 0 0 0-1-1H8a1 1 0 0 0-1 1v7"/><path d="M7 3v4a1 1 0 0 0 1 1h7"/>',
    open: '<path d="m6 14 1.5-2.9A2 2 0 0 1 9.24 10H20a2 2 0 0 1 1.94 2.5l-1.54 6a2 2 0 0 1-1.95 1.5H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H18a2 2 0 0 1 2 2v2"/>',
    code: '<polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/>',
    copy: '<rect width="14" height="14" x="8" y="8" rx="2" ry="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>',
    power: '<path d="M12 2v10"/><path d="M18.4 6.6a9 9 0 1 1-12.77.04"/>',
    trash: '<path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/><line x1="10" x2="10" y1="11" y2="17"/><line x1="14" x2="14" y1="11" y2="17"/>',
}

/** @param {keyof LUCIDE} name */
const lucide = (name, size = 22) =>
    `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" ` +
    'stroke="currentColor" stroke-width="2.25" stroke-linecap="round" ' +
    `stroke-linejoin="round" aria-hidden="true">${LUCIDE[name]}</svg>`

const el = (tagName, className, html) => {
    const node = document.createElement(tagName)
    if (className) {
        node.className = className
    }
    if (html) {
        node.innerHTML = html
    }
    return node
}

const SVG_NS = 'http://www.w3.org/2000/svg'

/** Wedges on a wheel; a category with more blocks has more pages. */
const SLOTS = 8

/** The room over the wheel for the block under the pointer, full size. */
const PREVIEW_ROOM = 64

/** The rings' wedge colour when a button has none of its own. */
const RING_COLOUR = '#6B7280'
/** View's wedge. */
const VIEW_COLOUR = RING_COLOUR
/** Note's wedge: a sticky note's yellow. */
const NOTE_COLOUR = '#E2B32B'
/** Help's wedge. */
const HELP_COLOUR = '#E0A21B'
/** The clipboard's wedge and tab. */
const CLIPBOARD_COLOUR = '#0EA5C6'

/** Fired on the document to turn the minimap on or off (BuildPageContent.js). */
export const toggleMinimapEvent = 'toggle-minimap'

/** Delete's wedge: red, for taking away. */
const DELETE_COLOUR = '#E5484D'

/** The tab the wheel last showed, opened again next time if offered. */
let lastTab = null

// ---- what fits where --------------------------------------------------------

/**
 * The places on a block where another can go: its empty slots (or ones
 * holding only a number), the inside of its C-shape, and after it.
 * @param {Blockly.BlockSvg} block
 * @returns {Blockly.Connection[]}
 */
const placesOn = (block) => {
    const places = []
    for (const input of block.inputList) {
        const connection = input.connection
        if (!connection) {
            continue
        }
        const child = connection.targetBlock()
        if (
            input.type === Blockly.inputs.inputTypes.VALUE &&
            (!child || child.isShadow())
        ) {
            places.push(connection)
        } else if (input.type === Blockly.inputs.inputTypes.STATEMENT) {
            places.push(connection)
        }
    }
    if (block.nextConnection) {
        places.push(block.nextConnection)
    }
    return places
}

/**
 * The connection on `block` that would join `place`, or null.
 * @param {Blockly.Connection} place On the clicked block.
 * @param {Blockly.Block} block The block that would go there.
 */
const joinerFor = (place, block) => {
    const own =
        place.type === Blockly.ConnectionType.INPUT_VALUE
            ? block.outputConnection
            : block.previousConnection
    if (!own) {
        return null
    }
    const want = place.getCheck()
    const have = own.getCheck()
    if (want && have && !want.some((type) => have.includes(type))) {
        return null
    }
    // a step block only goes inside a loop (stepBlocks.js)
    if (stepBlockTypes.has(block.type)) {
        const host = place.getSourceBlock()
        const loopInside =
            loopBlockTypes.has(host.type) && place !== host.nextConnection
        if (!loopInside && !insideLoop(host)) {
            return null
        }
    }
    return own
}

/** The first place on `target` that `block` fits, as [place, joiner]. */
const fitOn = (target, block) => {
    for (const place of placesOn(target)) {
        const joiner = joinerFor(place, block)
        if (joiner) {
            return [place, joiner]
        }
    }
    return null
}

/** A block's words, for its name over the hub and for screen readers. */
const blockName = (block) =>
    block
        .toString()
        // the help mark at the end reads as its alt text
        .replace(/\s*(\?|Info)\s*$/, '')
        .replace(/\s+/g, ' ')

/** A wedge of a ring, from angle a0 to a1 (radians), as an SVG path. */
const wedgePath = (inner, outer, a0, a1) => {
    const at = (r, a) => `${(Math.cos(a) * r).toFixed(2)} ${(Math.sin(a) * r).toFixed(2)}`
    return (
        `M ${at(inner, a0)} L ${at(outer, a0)} ` +
        `A ${outer} ${outer} 0 0 1 ${at(outer, a1)} ` +
        `L ${at(inner, a1)} A ${inner} ${inner} 0 0 0 ${at(inner, a0)} Z`
    )
}

// ---- the placeholder block --------------------------------------------------

/**
 * A real block that holds a slot while a block for it is picked: green,
 * blank, saying Add Block. One stacks (for a gap, a mouth, over or under
 * a block); one is round (for a socket). It comes and goes with no events,
 * so nothing is saved or undone while it is there, and gives no Python.
 * (Blockly's insertion markers would keep it out of a save too, but they
 * are drawn grey and without words.)
 */
const PLACEHOLDER = 'proto_add_block'
const PLACEHOLDER_VALUE = 'proto_add_value'
const PLACEHOLDER_COLOUR = '#34B27D'
const PLACEHOLDER_TEXT = '+  Add Block'

const registerPlaceholders = () => {
    if (Blockly.Blocks[PLACEHOLDER]) return
    Blockly.Blocks[PLACEHOLDER] = {
        init() {
            this.appendDummyInput().appendField(PLACEHOLDER_TEXT)
            this.setPreviousStatement(true)
            this.setNextStatement(true)
            this.setColour(PLACEHOLDER_COLOUR)
        },
    }
    Blockly.Blocks[PLACEHOLDER_VALUE] = {
        init() {
            this.appendDummyInput().appendField(PLACEHOLDER_TEXT)
            this.setOutput(true)
            this.setColour(PLACEHOLDER_COLOUR)
        },
    }
    pythonGenerator.forBlock[PLACEHOLDER] = () => ''
    pythonGenerator.forBlock[PLACEHOLDER_VALUE] = () => ['0', Order.ATOMIC]
}

// ---- the ring's look ---------------------------------------------------------

/**
 * @typedef {{icon?: string, image?: string, label: string, colour?: string,
 *     act: () => void, opens?: boolean}} RingItem
 */

/** Sizes of a ring's buttons (styles.css, .ring-wheel__tile and __label). */
const RING_SIZES = {
    full: { tile: 46, gap: 4, font: 12 },
    compact: { tile: 32, gap: 2, font: 10.5 },
}
let measurer = null
/** How wide a ring button's name is, in px (its font is the page's, bold). */
const labelWidth = (text, font) => {
    measurer ??= document.createElement('canvas').getContext('2d')
    measurer.font = `800 ${font}px ${getComputedStyle(document.body).fontFamily}`
    return measurer.measureText(text).width
}

/**
 * The radius a ring needs for every button's name to sit inside its own
 * wedge: from `least` up, until each name's box is clear of the hub, the
 * rim and the wedge's sides. (Ring and wedge places as in ringWheel.)
 */
const ringRadiusFor = (items, least, compact) => {
    const count = items.length
    if (count < 2) return least
    const { tile, gap, font } = RING_SIZES[compact ? 'compact' : 'full']
    const height = font * 1.3
    const widths = items.map((item) => labelWidth(item.label, font) + 4)
    const step = (2 * Math.PI) / count
    const first = count === 2 ? Math.PI : -Math.PI / 2
    const MARGIN = 3
    const fits = (radius) => {
        const hub = radius * 0.34
        const outer = radius - 4
        const out = (hub + radius) / 2 + 2
        return widths.every((width, index) => {
            const angle = first + index * step
            // the name's middle: under the tile, the button centred on `out`
            const x = Math.cos(angle) * out
            const y = Math.sin(angle) * out + (tile + gap) / 2
            return [
                [x - width / 2, y - height / 2],
                [x + width / 2, y - height / 2],
                [x - width / 2, y + height / 2],
                [x + width / 2, y + height / 2],
            ].every(([px, py]) => {
                const far = Math.hypot(px, py)
                if (far < hub + MARGIN || far > outer - MARGIN) return false
                // how far round from the wedge's middle line, as a distance
                let turn = Math.atan2(py, px) - angle
                turn = Math.atan2(Math.sin(turn), Math.cos(turn))
                return Math.abs(turn) <= step / 2 && far * Math.sin(step / 2 - Math.abs(turn)) >= MARGIN
            })
        })
    }
    let radius = least
    while (!fits(radius) && radius < least * 1.6) radius += 4
    return radius
}

/**
 * A small wheel, drawn like the block wheel: a coloured wedge per button
 * with its icon on a white tile and its name, round a white hub that is
 * the middle button. Wiring the buttons is the caller's.
 * @param {RingItem[]} items
 * @param {{icon: string, label: string}} middle
 */
const ringWheel = (items, middle, scale = 1) => {
    const count = items.length
    const compact = scale < 1
    const least =
        (count === 1 ? 114 : count <= 2 ? 124 : count <= 4 ? 130 : count <= 7 ? 150 : 172) * scale
    const radius = ringRadiusFor(items, least, compact)
    const hub = radius * 0.34
    const Wheel = el('div', 'wheel ring-wheel__disc')
    Wheel.style.width = Wheel.style.height = `${radius * 2}px`
    const Disc = document.createElementNS(SVG_NS, 'svg')
    Disc.setAttribute('class', 'wheel-disc')
    Disc.setAttribute('viewBox', `${-radius} ${-radius} ${radius * 2} ${radius * 2}`)
    const Rim = document.createElementNS(SVG_NS, 'circle')
    Rim.setAttribute('class', 'wheel-rim ring-wheel__rim')
    Rim.setAttribute('r', String(radius - 1))
    Disc.append(Rim)
    Wheel.append(Disc)

    // two buttons sit left and right; more start at the top
    const step = (2 * Math.PI) / count
    const first = count === 2 ? Math.PI : -Math.PI / 2
    const out = (hub + radius) / 2 + 2
    const parts = items.map((item, index) => {
        const angle = first + index * step
        const colour = item.colour ?? RING_COLOUR
        const Wedge = document.createElementNS(SVG_NS, 'path')
        const outer = radius - 4
        Wedge.setAttribute(
            'd',
            count === 1
                ? `M 0 ${-outer} A ${outer} ${outer} 0 1 1 0 ${outer} A ${outer} ${outer} 0 1 1 0 ${-outer} Z ` +
                      `M 0 ${-hub} A ${hub} ${hub} 0 1 0 0 ${hub} A ${hub} ${hub} 0 1 0 0 ${-hub} Z`
                : wedgePath(hub, outer, angle - step / 2, angle + step / 2),
        )
        Wedge.setAttribute('class', 'wheel-wedge ring-wheel__wedge')
        Wedge.style.setProperty('--colour', colour)
        Disc.append(Wedge)

        // the wedge takes the pointer (the tile on it does not); the tile
        // is the button for the keyboard
        const Item = el('button', 'ring-wheel__item')
        Item.type = 'button'
        Item.setAttribute('aria-label', item.label)
        Item.style.left = `${radius + Math.cos(angle) * out}px`
        Item.style.top = `${radius + Math.sin(angle) * out}px`
        Item.style.setProperty('--colour', colour)
        Item.style.setProperty('--delay', `${index * 10}ms`)
        const Tile = el('span', 'ring-wheel__tile', item.icon ? lucide(item.icon, compact ? 18 : 24) : '')
        if (item.image) {
            const Image = el('img')
            Image.src = item.image
            Image.alt = ''
            Tile.append(Image)
        }
        Item.append(Tile, el('span', 'ring-wheel__label'))
        Item.lastChild.textContent = item.label
        Wheel.append(Item)
        Wedge.addEventListener('pointerenter', () => Item.classList.add('is-hover'))
        Wedge.addEventListener('pointerleave', () => Item.classList.remove('is-hover'))
        return { item, Wedge, Item, angle, step }
    })

    const Middle = el('button', 'radial-middle ring-wheel__hub', lucide(middle.icon, compact ? 18 : 26))
    Middle.type = 'button'
    Middle.title = middle.label
    Middle.setAttribute('aria-label', middle.label)
    Middle.style.width = Middle.style.height = `${hub * 2}px`
    Wheel.append(Middle)
    return { Wheel, radius, Middle, parts }
}

/** How far the outer arc reaches past its ring, and its gap from it. */
const OUTER_BAND = 92
const OUTER_GAP = 8

/**
 * A ring button's own buttons (`children`), on an arc just outside the
 * ring, centred on that button's wedge. The ring stays as it is.
 * @param {HTMLElement} Wheel The ring's wheel, which the arc goes in.
 * @param {number} radius The ring's radius.
 * @param {number} angle The middle of the button's wedge, in radians.
 * @param {RingItem[]} children
 */
const outerArc = (Wheel, radius, angle, children, scale = 1) => {
    const compact = scale < 1
    const inner = radius + OUTER_GAP * scale
    // (deep enough on a small ring for a tile and its name under it)
    const outer = inner + Math.max(76, OUTER_BAND * scale)
    const Arc = el('div', 'ring-wheel__outer')
    const Disc = document.createElementNS(SVG_NS, 'svg')
    Disc.setAttribute('class', 'wheel-disc')
    Disc.setAttribute('viewBox', `${-outer} ${-outer} ${outer * 2} ${outer * 2}`)
    // (inset first: the shorthand would undo left and top)
    Object.assign(Disc.style, {
        inset: 'auto',
        left: `${radius - outer}px`,
        top: `${radius - outer}px`,
        width: `${outer * 2}px`,
        height: `${outer * 2}px`,
    })
    Arc.append(Disc)
    // each button gets about as much arc as a tile and its name need (the
    // longest, Clipboard, on the small ring too)
    const step = Math.min(Math.PI / 4, (compact ? 108 : 104) / ((inner + outer) / 2))
    const start = angle - (step * (children.length - 1)) / 2
    const middle = (inner + outer) / 2
    const parts = children.map((item, index) => {
        const at = start + index * step
        const colour = item.colour ?? RING_COLOUR
        const Back = document.createElementNS(SVG_NS, 'path')
        Back.setAttribute('d', wedgePath(inner, outer, at - step / 2, at + step / 2))
        Back.setAttribute('class', 'ring-wheel__outer-back')
        Disc.append(Back)
        const Wedge = document.createElementNS(SVG_NS, 'path')
        Wedge.setAttribute('d', wedgePath(inner + 3, outer - 3, at - step / 2 + 0.01, at + step / 2 - 0.01))
        Wedge.setAttribute('class', 'wheel-wedge ring-wheel__wedge')
        Wedge.style.setProperty('--colour', colour)
        Disc.append(Wedge)
        const Item = el('button', 'ring-wheel__item')
        Item.type = 'button'
        Item.setAttribute('aria-label', item.label)
        Item.style.left = `${radius + Math.cos(at) * middle}px`
        Item.style.top = `${radius + Math.sin(at) * middle}px`
        Item.style.setProperty('--colour', colour)
        Item.style.setProperty('--delay', `${index * 30}ms`)
        Item.append(el('span', 'ring-wheel__tile', lucide(item.icon, compact ? 16 : 22)), el('span', 'ring-wheel__label'))
        Item.lastChild.textContent = item.label
        Arc.append(Item)
        Wedge.addEventListener('pointerenter', () => Item.classList.add('is-hover'))
        Wedge.addEventListener('pointerleave', () => Item.classList.remove('is-hover'))
        return { item, Wedge, Item }
    })
    Wheel.append(Arc)
    return { Arc, parts, reach: outer }
}

/**
 * A ring under a button outside the canvas (File in the top bar), by
 * click only. A click outside it, or Escape, closes it.
 * @param {HTMLElement} Anchor The button it opens from.
 * @param {RingItem[]} items
 */
export const openRingMenu = (Anchor, items) => {
    document.querySelector('.ring-wheel--floating')?.remove()
    const Floating = el('div', 'radial-menu ring-wheel ring-wheel--floating')
    const done = () => {
        Floating.remove()
        document.removeEventListener('pointerdown', outside, true)
        document.removeEventListener('keydown', onKey)
    }
    const { Wheel, radius, Middle, parts } = ringWheel(items, { icon: 'x', label: 'Close' })
    for (const { item, Wedge, Item } of parts) {
        for (const Target of [Wedge, Item]) {
            Target.addEventListener('click', () => {
                done()
                item.act()
            })
        }
    }
    Middle.addEventListener('click', done)
    const box = Anchor.getBoundingClientRect()
    const x = Math.min(
        Math.max(box.left + box.width / 2, radius + 8),
        window.innerWidth - radius - 8,
    )
    Floating.style.left = `${x}px`
    // under the button, moved up if it would run off the bottom
    Floating.style.top = `${Math.min(box.bottom + radius + 10, window.innerHeight - radius - 8)}px`
    Floating.append(Wheel)
    document.body.append(Floating)
    const outside = (event) => {
        if (!Floating.contains(event.target) && !Anchor.contains(event.target)) {
            done()
        }
    }
    const onKey = (event) => {
        if (event.key === 'Escape') done()
    }
    document.addEventListener('pointerdown', outside, true)
    document.addEventListener('keydown', onKey)
}

// ---- the menu ---------------------------------------------------------------

/**
 * Starts the block wheel on a workspace.
 * @param {Blockly.WorkspaceSvg} workspace
 * @param {HTMLElement} Canvas The element around the canvas (positioned).
 * @param {{openDevices?: () => void, multiselect?: () => object,
 *     revealIssues?: (blockId: string) => HTMLElement[],
 *     showCode?: (block: object) => void}} [hooks]
 *     The editor's Devices pop-up, its multiselect plugin, the Issues
 *     drawer opened at a block's issues (their rows), and the Code tab
 *     opened at a block's lines.
 * @returns {() => void} Stops it.
 */
export const startRadialMenu = (workspace, Canvas, hooks = {}) => {
    // on while the page's body has the class (the full IDE's switch), or a
    // library editor's root has it (mountEditor's `simplified`)
    const isOn = () => Boolean(Canvas.closest('.simplified'))

    // The toolbox and its block list go while the menu is on. Blockly
    // shows them again on its own (the block list each time it is
    // refreshed), so while the menu is on they refuse to show. Hidden,
    // they take no room on the canvas (ProtoMetrics in mods.js) and a
    // block dropped where they were is not deleted.
    const toolbox = workspace.getToolbox()
    const flyout = toolbox?.getFlyout?.()
    const toolboxShow = toolbox?.setVisible?.bind(toolbox)
    const flyoutShow = flyout?.setVisible?.bind(flyout)
    if (toolboxShow) {
        toolbox.setVisible = (visible) => toolboxShow(visible && !isOn())
    }
    if (flyoutShow) {
        flyout.setVisible = (visible) => flyoutShow(visible && !isOn())
    }
    const showToolbox = (shown) => {
        toolboxShow?.(shown)
        flyoutShow?.(shown)
        Blockly.svgResize(workspace)
    }
    let wasOn = isOn()
    showToolbox(!wasOn)
    // The ? on each block (its cheatsheet entry) goes while the menu is
    // on: Help in a block's ring opens the same entry, and the blocks are
    // shorter without it. Only hidden, so it is back when the menu is off.
    const flyoutWorkspace = () => workspace.getToolbox()?.getFlyout?.()?.getWorkspace()
    const showHelpMarks = (on, shown) => {
        if (!on) return
        for (const block of on.getAllBlocks(false)) {
            const field = block.getField('info_icon')
            if (field && field.isVisible() !== shown) {
                field.setVisible(shown)
            }
        }
        Blockly.renderManagement.triggerQueuedRenders(on)
    }
    showHelpMarks(workspace, !wasOn)
    const onCreate = (event) => {
        if (isOn() && event.type === Blockly.Events.BLOCK_CREATE) {
            showHelpMarks(workspace, false)
        }
    }
    workspace.addChangeListener(onCreate)

    const watchBody = new MutationObserver(() => {
        if (isOn() === wasOn) {
            return
        }
        wasOn = isOn()
        close()
        stopSelecting()
        showHelpMarks(workspace, !wasOn)
        showHelpMarks(flyoutWorkspace(), !wasOn)
        showToolbox(!wasOn)
    })
    watchBody.observe(document.body, {
        attributes: true,
        attributeFilter: ['class'],
    })

    /**
     * The toolbox's categories with their blocks, as the block list shows
     * them (its blocks carry the devices picked, so they are copied).
     */
    const categories = () => {
        const flyoutBlocks = new Map()
        const listed = flyoutWorkspace()
        // the block list is drawn again now and then: its pictures go
        // without the ? too
        showHelpMarks(listed, false)
        for (const block of listed?.getTopBlocks(true) ?? []) {
            if (!flyoutBlocks.has(block.type)) {
                flyoutBlocks.set(block.type, block)
            }
        }
        return (workspace.options.languageTree?.contents ?? [])
            .filter((item) => item.kind === 'category' && item.contents)
            .map((item) => ({
                name: item.name,
                colour: item.colour,
                blocks: item.contents
                    .filter((entry) => entry.kind === 'block')
                    .map((entry) => flyoutBlocks.get(entry.type))
                    .filter(Boolean),
            }))
    }

    /** Where the canvas was last pressed, in the page: where a note goes. */
    let press = { x: 0, y: 0 }
    /** Where the open menu hangs from, in the page: the press or its button. */
    let anchor = { x: 0, y: 0 }
    /** The button that opened the menu, if one did (a press on it closes it). */
    let openedBy = null
    // Nothing outside the menu is covered: a press anywhere else closes it
    // and goes on to what it was on, so its click still does what it does
    // there (a block's ring, a slot's Add Block); a press inside keeps it.
    const onPress = (event) => {
        if (pressWhileOpening(event)) return
        const inside = [Menu, SelectBar, gridOpen() ? Column : null].some((Part) =>
            Part?.contains(event.target),
        )
        // on or close by the placeholder is still Add Block there: the panel
        // and the placeholder stay
        if (inside || nearGhost({ x: event.clientX, y: event.clientY }, event.target)) {
            return
        }
        if (Canvas.contains(event.target)) {
            press = { x: event.clientX, y: event.clientY }
        }
        if (Menu && openedBy?.contains(event.target)) {
            openedBy.closedMenu = true
        }
        close()
    }
    document.addEventListener('pointerdown', onPress, true)

    /**
     * A press where a ring that is still springing open will be: the ring
     * is open at once, and the press is on what is there then (else it
     * would fall on the canvas under the small ring, and close it).
     */
    var pressWhileOpening = (event) => {
        if (!Menu?.classList.contains('ring-wheel') || event.button !== 0) return false
        const opening = Menu.getAnimations()
        // (on the small ring too: what is there now is not what will be)
        if (!opening.length) return false
        const box = Canvas.getBoundingClientRect()
        const middle = { x: box.left + parseFloat(Menu.style.left), y: box.top + parseFloat(Menu.style.top) }
        if (Math.hypot(event.clientX - middle.x, event.clientY - middle.y) > (Menu.ringReach ?? 0)) return false
        for (const each of opening) each.finish()
        const Button = buttonAt({ x: event.clientX, y: event.clientY })
        if (!Button) return true
        event.preventDefault()
        event.stopPropagation()
        const up = (release) => {
            document.removeEventListener('pointerup', up, true)
            if (buttonAt({ x: release.clientX, y: release.clientY }) !== Button) return
            // (its click, if one follows, is not a second pick)
            pickedAt = Date.now()
            Button.radialAct()
        }
        document.addEventListener('pointerup', up, true)
        return true
    }

    let Menu = null
    /** Moves between pages from the keyboard while the wheel is open. */
    let turnPage = null
    /**
     * Closes the open menu, and the ghost of where a block would go, unless
     * `keep`: a menu opening the next one keeps the ghost.
     */
    /** The block whose ring is open: tapping it selected it. */
    let ringBlock = null
    const close = (options) => {
        // that block is not left selected (with its outline) once its ring
        // is done: not after X, nor a tap off it, nor what was picked on
        // it (a step that opens more, like Add, keeps it till that is
        // done; Select keeps its picks)
        if (ringBlock && !options?.keep && !SelectBar) {
            ringBlock = null
            Blockly.getFocusManager().focusNode(workspace)
        }
        openedBy?.classList.remove('is-open')
        for (const Button of Column?.children ?? []) Button.classList.remove('is-open')
        const from = openedBy
        openedBy = null
        if (Menu?.classList.contains('ring-wheel') && !options?.instant) {
            ringOut(Menu, from)
        } else {
            Menu?.remove()
        }
        Menu = null
        turnPage = null
        showGridTab = null
        if (!options?.keep) {
            dropGhost()
        }
        greyColumn?.()
    }

    // ---- the ghost: where a block picked from a slot's ring goes ----

    registerPlaceholders()
    /** The placeholder block in the slot being filled, or null. */
    let Ghost = null
    /** Runs a change to the canvas that is no edit: no undo, no save. */
    const quietly = (change) => {
        Blockly.Events.disable()
        try {
            return change()
        } finally {
            Blockly.Events.enable()
            Blockly.renderManagement.triggerQueuedRenders(workspace)
        }
    }
    const dropGhost = () => {
        const placeholder = Ghost
        Ghost = null
        if (placeholder && !placeholder.isDisposed()) {
            // (the blocks round it close up again; a socket gets its number back)
            quietly(() => placeholder.dispose(true))
        }
    }
    // never left in a program: gone when the page goes, and any that a
    // save caught anyway is taken out when the program loads
    window.addEventListener('pagehide', dropGhost)
    const sweepPlaceholders = (event) => {
        if (event.type !== Blockly.Events.BLOCK_CREATE && event.type !== Blockly.Events.FINISHED_LOADING) return
        const stray = workspace
            .getAllBlocks(false)
            .filter((block) => (block.type === PLACEHOLDER || block.type === PLACEHOLDER_VALUE) && block !== Ghost)
        if (stray.length) quietly(() => stray.forEach((block) => block.dispose(true)))
    }
    workspace.addChangeListener(sweepPlaceholders)
    /** How far round the placeholder a press still counts as on it, in pixels. */
    const GHOST_REACH = 22
    /**
     * Whether `point` (in the page) is on or close by the placeholder; a
     * press on another block (the one over it, say) is that block's.
     * @param {Element} [target] What was pressed, if known.
     */
    var nearGhost = (point, target) => {
        if (!Ghost || Ghost.isDisposed()) return false
        const on = target?.closest?.('.blocklyBlockCanvas [data-id]')
        if (on && !Ghost.getSvgRoot().contains(on)) return false
        // a slot there of its own (a C's mouth by it, a socket) is that slot
        if (
            slotAt(point) ||
            workspace.getAllBlocks(false).some((block) => block !== Ghost && !block.isShadow() && socketAt(block, point))
        ) {
            return false
        }
        // its own shape: over a stack, its group holds the blocks under too
        const box = Ghost.pathObject.svgPath.getBoundingClientRect()
        return (
            point.x >= box.left - GHOST_REACH &&
            point.x <= box.right + GHOST_REACH &&
            point.y >= box.top - GHOST_REACH &&
            point.y <= box.bottom + GHOST_REACH
        )
    }
    /** How wide a slot by a block reaches, in workspace units. */
    const GHOST = { w: 170, h: 40 }
    /**
     * The ghost: a placeholder block put in the slot, so the blocks round
     * it make room as for a real one. Picking a block puts it there in its
     * place; closing the panel takes it away.
     */
    const showGhost = (slot) => {
        dropGhost()
        Ghost = quietly(() => {
            const placeholder = workspace.newBlock(
                slot.side === 'input' ? PLACEHOLDER_VALUE : PLACEHOLDER,
            )
            placeholder.initSvg()
            placeholder.render()
            placeholder.getSvgRoot().classList.add('proto-placeholder')
            placeholder.setMovable(false)
            placeholder.setDeletable(false)
            if (slot.side === 'free') {
                placeholder.moveTo(new Blockly.utils.Coordinate(slot.at.x, slot.at.y))
            } else if (slot.side === 'input') {
                slot.connection.connect(placeholder.outputConnection)
            } else if (slot.side === 'inside') {
                slot.connection.connect(placeholder.previousConnection)
            } else if (slot.side === 'after') {
                slot.block.nextConnection.connect(placeholder.previousConnection)
            } else {
                // over a stack: the stack stays where it is
                joinAbove(placeholder, slot.block)
            }
            return placeholder
        })
    }

    /** A picture of the round placeholder, for the button by a number. */
    const placeholderPicture = () =>
        quietly(() => {
            const block = workspace.newBlock(PLACEHOLDER_VALUE)
            block.initSvg()
            block.render()
            Blockly.renderManagement.triggerQueuedRenders(workspace)
            const Picture = picture({ svgRoot: block.getSvgRoot().cloneNode(true) })
            block.dispose(false)
            return Picture
        })
    const onKey = (event) => {
        if (event.key === 'Escape' && SelectBar && !Menu) {
            stopSelecting()
            return
        }
        if (!Menu) {
            return
        }
        if (event.key === 'Escape') {
            close()
        } else if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key) && turnPage) {
            event.preventDefault()
            turnPage(event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 1)
        }
    }
    document.addEventListener('keydown', onKey)

    /** A point in the page, as a point on the canvas element. */
    const local = ({ x, y }) => {
        const box = Canvas.getBoundingClientRect()
        return { x: x - box.left, y: y - box.top }
    }

    const ripple = (point) => {
        const { x, y } = local(point)
        const Ripple = el('div', 'radial-ripple')
        Ripple.style.left = `${x}px`
        Ripple.style.top = `${y}px`
        Ripple.addEventListener('animationend', () => Ripple.remove())
        Canvas.append(Ripple)
    }

    const pulse = (block) => {
        const shape = block.pathObject?.svgPath ?? block.getSvgRoot()
        const box = shape.getBoundingClientRect()
        const { x, y } = local({ x: box.left, y: box.top })
        const Pulse = el('div', 'block-pulse')
        Object.assign(Pulse.style, {
            left: `${x}px`,
            top: `${y}px`,
            width: `${box.width}px`,
            height: `${box.height}px`,
        })
        Pulse.addEventListener('animationend', () => Pulse.remove())
        Canvas.append(Pulse)
    }

    // A block on a wheel is a block from the (hidden) block list, or a
    // stand-in for a clipboard stack: { state, svgRoot, name }.
    const stateOf = (source) =>
        source.state ??
        Blockly.serialization.blocks.save(source, {
            addCoordinates: false,
            addNextBlocks: false,
        })
    const svgRootOf = (source) => source.svgRoot ?? source.getSvgRoot()

    /**
     * Whether a copy of a block (or a clipboard stack) still fits the
     * editor's caps (maxBlocks, maxInstances), as the toolbox's block list
     * greys out a block that does not: the wheel puts a block in without
     * the list, so it asks first. Its slots' hidden numbers do not count
     * (mods.js).
     */
    const fitsCaps = (source) => {
        const counts = {}
        const count = (state) => {
            if (!state?.type) return
            counts[state.type] = (counts[state.type] ?? 0) + 1
            for (const input of Object.values(state.inputs ?? {})) count(input.block)
            count(state.next?.block)
        }
        count(stateOf(source))
        return workspace.isCapacityAvailable(counts)
    }
    /** Says a block is not put in because the caps are reached. */
    const sayFull = () =>
        showToast('info', 'No more of that block', 'Delete one from your program to use it again.', {
            key: 'block-cap',
        })
    const nameOf = (source) => source.name ?? blockName(source)

    /**
     * A picture of a block from the (hidden) block list: a copy of its
     * drawing, in a wrapper with the canvas's renderer and theme classes so
     * Blockly's styles reach it. Its stripes and shadows refer to patterns
     * in the canvas's own defs, which are on the page. It is sized once on
     * the page (fitPicture), where its drawing can be measured.
     * @param {Blockly.BlockSvg} block
     * @returns {HTMLElement}
     */
    const picture = (block) => {
        const svg = document.createElementNS(SVG_NS, 'svg')
        const copy = svgRootOf(block).cloneNode(true)
        if (block.state) {
            svg.dataset.stack = 'true'
        }
        copy.removeAttribute('transform')
        copy.classList.remove('blocklySelected')
        // the outlines Blockly draws on a connection while a block is
        // dragged near it; off the canvas they would show, in white
        copy.querySelectorAll('.blocklyHighlightedConnectionPath').forEach(
            (path) => path.remove(),
        )
        svg.append(copy)
        const Frame = el('span', 'radial-block-picture')
        const injection = workspace.getInjectionDiv()
        for (const name of injection.classList) {
            if (name !== 'injectionDiv') {
                Frame.classList.add(name)
            }
        }
        Frame.append(svg)
        return Frame
    }

    /**
     * Sizes a picture to its drawing (Blockly's own width leaves out the
     * arms of a C-shaped block), with a little room for the edges, as big
     * as fits in width by height but never past `most` times the canvas.
     * @param {SVGSVGElement} svg A picture's svg, on the page.
     */
    const fitPicture = (svg, width, height, most) => {
        // the outline: the group's own box counts parts Blockly keeps hidden
        // (a stack: the whole group, every block in it)
        const shape =
            (!svg.dataset.stack && svg.querySelector(':scope > g > .blocklyPath')) ||
            svg.firstElementChild
        const bbox = shape.getBBox()
        const box = [bbox.x - 2, bbox.y - 2, bbox.width + 4, bbox.height + 4]
        const scale = Math.min(width / box[2], height / box[3], most)
        svg.setAttribute('viewBox', box.join(' '))
        svg.setAttribute('width', String(box[2] * scale))
        svg.setAttribute('height', String(box[3] * scale))
    }

    // ---- what the wedges do ----

    /** Puts a copy of a toolbox block on the canvas, at the press or on a block. */
    const place = (source, target) => {
        if (!fitsCaps(source)) return sayFull()
        const state = stateOf(source)
        Blockly.Events.setGroup(true)
        try {
            const block = Blockly.serialization.blocks.append(state, workspace, {
                recordUndo: true,
            })
            if (target) {
                const fit = fitOn(target, block)
                if (!fit) {
                    block.dispose(false)
                    return
                }
                fit[0].connect(fit[1])
            } else {
                const at = Blockly.utils.svgMath.screenToWsCoordinates(
                    workspace,
                    new Blockly.utils.Coordinate(press.x, press.y),
                )
                block.moveTo(at)
                // (off any stack already there)
                moveClear(block)
            }
            // (it pulses where it went; it is not left selected)
            leaveUnselected()
            requestAnimationFrame(() => pulse(block))
        } finally {
            Blockly.Events.setGroup(false)
        }
    }

    /**
     * The block panel's tiles take every touch (touch-action: none in
     * styles.css), so a finger's drag up or down the panel would not scroll
     * it. When the press first moves more up or down than across, on a
     * touch screen, in a list that scrolls, the list follows the finger
     * until it lets go, and nothing is dragged out.
     * @param {PointerEvent} down The press.
     * @param {PointerEvent} move Its first move past the drag distance.
     * @param {Element} Inside What was pressed.
     * @returns {boolean} Whether the press scrolls the list.
     */
    const scrollsList = (down, move, Inside) => {
        const List = Inside.closest('.block-grid__body')
        if (
            down.pointerType === 'mouse' ||
            !List ||
            List.scrollHeight <= List.clientHeight ||
            Math.abs(move.clientY - down.clientY) <= Math.abs(move.clientX - down.clientX)
        ) {
            return false
        }
        let y = down.clientY
        const follow = (next) => {
            List.scrollTop += y - next.clientY
            y = next.clientY
        }
        const end = () => {
            document.removeEventListener('pointermove', follow, true)
            document.removeEventListener('pointerup', end, true)
            document.removeEventListener('pointercancel', end, true)
        }
        follow(move)
        document.addEventListener('pointermove', follow, true)
        document.addEventListener('pointerup', end, true)
        document.addEventListener('pointercancel', end, true)
        return true
    }

    /**
     * A block on the wheel can be dragged out as from the toolbox: once
     * the press moves, the block is made on the canvas under the pointer
     * (held at the same spot it was taken by) and Blockly drags it, ghost
     * and all. A press that does not move stays a click.
     * @param {PointerEvent} down The press on the block's wedge.
     * @param {SVGSVGElement} svg The block's picture on the wheel.
     * @param {Blockly.BlockSvg} source The toolbox block it shows.
     */
    const dragOut = (down, svg, source) => {
        if (down.button !== 0) {
            return
        }
        // (a block past the caps stays on the wheel: its click says why)
        if (!fitsCaps(source)) return
        down.preventDefault() // no text selection while dragging
        const onMove = (move) => {
            if (
                Math.hypot(
                    move.clientX - down.clientX,
                    move.clientY - down.clientY,
                ) < 5
            ) {
                return
            }
            stop()
            if (scrollsList(down, move, svg)) return
            // where on the block it was taken, in its own units, or its
            // middle when the press was on the wedge around it
            const frame = svg.getBoundingClientRect()
            const [boxX, boxY, boxWidth, boxHeight] = svg
                .getAttribute('viewBox')
                .split(' ')
                .map(Number)
            const along = (at, start, size) =>
                Math.min(Math.max((at - start) / size, 0.1), 0.9)
            const grab = {
                x: boxX + along(down.clientX, frame.left, frame.width) * boxWidth,
                y: boxY + along(down.clientY, frame.top, frame.height) * boxHeight,
            }
            close()
            const state = stateOf(source)
            const block = Blockly.serialization.blocks.append(state, workspace, {
                recordUndo: true,
            })
            const at = Blockly.utils.svgMath.screenToWsCoordinates(
                workspace,
                new Blockly.utils.Coordinate(move.clientX, move.clientY),
            )
            block.moveTo(new Blockly.utils.Coordinate(at.x - grab.x, at.y - grab.y))
            // a press on the new block, where the pointer is, starts
            // Blockly's own drag; the pointer's next moves carry it
            const under = document.elementFromPoint(move.clientX, move.clientY)
            if (under && block.getSvgRoot().contains(under)) {
                under.dispatchEvent(
                    new PointerEvent('pointerdown', {
                        bubbles: true,
                        cancelable: true,
                        composed: true,
                        clientX: move.clientX,
                        clientY: move.clientY,
                        button: 0,
                        buttons: 1,
                        pointerId: move.pointerId,
                        pointerType: move.pointerType,
                        isPrimary: true,
                    }),
                )
            }
        }
        const stop = () => {
            document.removeEventListener('pointermove', onMove, true)
            document.removeEventListener('pointerup', stop, true)
        }
        document.addEventListener('pointermove', onMove, true)
        document.addEventListener('pointerup', stop, true)
    }

    // ---- press and slide ----
    //
    // Past the first ring, a press can carry on: hold on Add Block (or
    // the wrench, or a category) and the next ring opens at once; slide
    // onto a category and it opens after a moment; let go on a block or
    // an action and it is picked. A plain click works as before.

    /** How long the pointer rests on a ring-opening button to open it. */
    const DWELL = 180
    /** How far the pointer moves after a ring opens before it counts. */
    const SETTLE = 12

    /** When the last press (of any pointer) began. */
    let lastPressAt = 0
    const notePress = () => {
        lastPressAt = performance.now()
    }
    document.addEventListener('pointerdown', notePress, true)

    /** Whether a press that opened a ring is still held. */
    let holding = false
    /** The button that press was on (its own release is no pick). */
    let heldFrom = null
    /** Where the pointer is, in the page. */
    let pointer = { x: 0, y: 0 }
    /** Where it was when the last ring opened, and whether it has left. */
    let settledFrom = { x: 0, y: 0 }
    let settled = true
    let hovered = null
    let dwellTimer = 0
    /** A pick made on release; the click that may follow is no second one. */
    let pickedAt = 0

    /**
     * Makes a menu button work by click, and by press and slide: one that
     * opens another ring (`opens`) does so as soon as it is pressed, and
     * the press stays held for the next ring.
     * @param {HTMLElement} Button
     * @param {() => void} act
     * @param {boolean} [opens]
     */
    const wire = (Button, plainAct, opens = false) => {
        const act = () => {
            popPicked(Button)
            plainAct()
        }
        Button.dataset.radial = opens ? 'opens' : 'pick'
        Button.radialAct = act
        Button.addEventListener('click', () => {
            // A ring opens under the finger when the tap on a block ends,
            // and the browser's click for that tap can come just after,
            // on the ring (its middle, Close): it is the tap's, not a pick.
            if (lastPressAt < (Menu?.openedAt ?? 0)) return
            // nor is a second tap straight after (a double tap): no one
            // picks from a ring a quarter of a second after it opens
            if (performance.now() - (Menu?.openedAt ?? 0) < 250) return
            if (Date.now() - pickedAt > 300) {
                act()
            }
        })
        if (opens) {
            Button.addEventListener('pointerdown', (event) => {
                if (event.button !== 0) {
                    return
                }
                event.preventDefault()
                holding = true
                heldFrom = Button
                pickedAt = Date.now() // its own click is not another
                act()
            })
        }
    }

    /** A ring just opened: what is under a held pointer does not count yet. */
    const armUnderPointer = () => {
        settledFrom = { ...pointer }
        settled = !holding
    }

    const buttonAt = ({ x, y }) =>
        document
            .elementFromPoint(x, y)
            ?.closest?.('.radial-menu [data-radial]') ?? null

    const hover = (Button) => {
        if (Button === hovered) {
            return
        }
        hovered?.classList.remove('radial-hover')
        hovered?.radialItem?.classList.remove('is-hover')
        clearTimeout(dwellTimer)
        hovered = Button
        Button?.classList.add('radial-hover')
        Button?.radialItem?.classList.add('is-hover')
        if (Button?.dataset.radial === 'opens') {
            dwellTimer = setTimeout(() => {
                if (holding && hovered === Button && Button.isConnected) {
                    hover(null)
                    heldFrom = Button
                    Button.radialAct()
                }
            }, DWELL)
        }
    }

    const onSlide = (event) => {
        pointer = { x: event.clientX, y: event.clientY }
        if (!holding) {
            return
        }
        if (!(event.buttons & 1)) {
            holding = false
            hover(null)
            return
        }
        if (
            !settled &&
            Math.hypot(pointer.x - settledFrom.x, pointer.y - settledFrom.y) >=
                SETTLE
        ) {
            settled = true
        }
        hover(settled ? buttonAt(pointer) : null)
    }

    const onLetGo = (event) => {
        if (!holding) {
            return
        }
        holding = false
        hover(null)
        const Button = buttonAt({ x: event.clientX, y: event.clientY })
        if (
            settled &&
            Button &&
            Button !== heldFrom &&
            Button.dataset.radial === 'pick'
        ) {
            pickedAt = Date.now()
            Button.radialAct()
        }
    }
    document.addEventListener('pointermove', onSlide, true)
    document.addEventListener('pointerup', onLetGo, true)

    /**
     * Opens a small wheel at the press, like the block wheel (ringWheel):
     * a wedge for each button round a hub that is Close or Back. The whole
     * wedge is the button, by click or by press and slide (wire).
     * @param {RingItem[]} items `opens` marks one that opens another ring.
     * @param {{icon: string, label: string, act: () => void}} middle
     */
    /**
     * @param {{scale?: number}} [options] `scale` under 1 draws it smaller
     *     (the block ring), names still big enough to read.
     */
    const ring = (items, middle, { scale = 1 } = {}) => {
        const opener = openedBy
        close({ keep: true, instant: true })
        openedBy = opener
        opener?.classList.add('is-open')
        const { Wheel, radius, Middle, parts } = ringWheel(items, middle, scale)
        Menu = el('div', scale < 1 ? 'radial-menu ring-wheel ring-wheel--compact' : 'radial-menu ring-wheel')
        const Ring = Menu
        // where it hangs from, moved just enough to be all on the canvas
        // (again, further, when an outer arc opens)
        const { x, y } = local(anchor)
        const placeRing = (reach) => {
            const box = Canvas.getBoundingClientRect()
            let left = Math.min(Math.max(x, reach), box.width - reach)
            // right of the categories down the left, where it would reach them
            const column = Column?.getBoundingClientRect()
            if (column?.width && Math.abs(y - (column.top + column.height / 2 - box.top)) < column.height / 2 + reach) {
                left = Math.min(Math.max(left, column.right - box.left + 8 + reach), box.width - reach)
            }
            // left of the drawers' tabs down the right (Cheatsheet, Code,
            // Issues), where it would reach them; right of one down the
            // left (a lesson's Task tab, on the canvas's left edge)
            for (const Tab of (Canvas.closest('.proto-ide') ?? document).querySelectorAll('.drawer-tab')) {
                const tab = Tab.getBoundingClientRect()
                if (!tab.width || tab.left - box.left > box.width + reach) continue
                const tabTop = tab.top - box.top
                const tabBottom = tab.bottom - box.top
                if (y + reach < tabTop || y - reach > tabBottom) continue
                if (tab.left + tab.width / 2 - box.left < box.width / 2) {
                    left = Math.min(Math.max(left, tab.right - box.left + 8 + reach), box.width - reach)
                } else {
                    left = Math.min(left, tab.left - box.left - 8 - reach)
                }
            }
            // clear of the buttons in the corners too: below Add Block and
            // Devices, above Tidy Up and View, when it reaches across them
            let low = reach
            let high = box.height - reach
            for (const Corner of [ViewButton]) {
                const corner = Corner?.getBoundingClientRect()
                if (!corner?.width) continue
                const from = corner.left - box.left
                const to = corner.right - box.left
                if (left + reach < from || left - reach > to) continue
                if (corner.top - box.top < box.height / 2) {
                    low = Math.max(low, corner.bottom - box.top + 8 + reach)
                } else {
                    high = Math.min(high, corner.top - box.top - 8 - reach)
                }
            }
            Ring.style.left = `${left}px`
            Ring.style.top = `${Math.min(Math.max(y, low), Math.max(low, high))}px`
        }
        placeRing(radius + 10)

        // a button with `children` opens them on an arc outside the ring,
        // and closes it again; one arc at a time
        let open = null
        const toggleArc = (part) => {
            const same = open?.part === part
            open?.arc.Arc.remove()
            open?.part.Wedge.classList.remove('is-open')
            open = null
            if (same) {
                placeRing(radius + 10)
                return
            }
            const arc = outerArc(Wheel, radius, part.angle, part.item.children, scale)
            for (const child of arc.parts) {
                child.Wedge.radialItem = child.Item
                wire(child.Wedge, child.item.act)
                wire(child.Item, child.item.act)
            }
            part.Wedge.classList.add('is-open')
            open = { part, arc }
            placeRing(arc.reach + 10)
        }
        for (const part of parts) {
            const { item, Wedge, Item } = part
            const act = item.children ? () => toggleArc(part) : item.act
            Wedge.radialItem = Item
            wire(Wedge, act, item.opens)
            wire(Item, act, item.opens)
        }
        wire(Middle, middle.act)
        Menu.append(Wheel)
        Menu.ringReach = radius
        Menu.openedAt = performance.now()
        Canvas.append(Menu)
        ringIn(Menu, opener)
        armUnderPointer()
    }

    /** The open ring's middle, in the page (where it was moved to fit). */
    const ringMiddle = () => {
        const box = Menu?.querySelector('.ring-wheel__hub')?.getBoundingClientRect()
        return box ? { x: box.left + box.width / 2, y: box.top + box.height / 2 } : anchor
    }

    /** How far `Ring`'s middle is from the middle of `Button`, in pixels. */
    const offsetTo = (Ring, Button) => {
        const box = Button?.isConnected ? Button.getBoundingClientRect() : null
        if (!box?.width) return { dx: 0, dy: 0 }
        const at = Ring.getBoundingClientRect()
        return { dx: box.left + box.width / 2 - at.left, dy: box.top + box.height / 2 - at.top }
    }
    /** A ring opening: it springs out of its button, or from its middle. */
    const ringIn = (Ring, Button) => {
        const { dx, dy } = offsetTo(Ring, Button)
        Ring.animate(
            [
                { translate: `${dx}px ${dy}px`, scale: 0.15, opacity: 0 },
                { translate: '0px 0px', scale: 1, opacity: 1 },
            ],
            { duration: 150, easing: 'cubic-bezier(0.2, 0.9, 0.3, 1.15)' },
        )
    }
    /** A ring closing: it shrinks back into its button, then is gone. */
    const ringOut = (Ring, Button) => {
        Ring.style.pointerEvents = 'none'
        for (const Part of Ring.querySelectorAll('*')) Part.style.pointerEvents = 'none'
        const { dx, dy } = offsetTo(Ring, Button)
        // (a pick pops first, then it all goes)
        const picked = Ring.querySelector('.is-picked')
        const leave = Ring.animate(
            [
                { translate: '0px 0px', scale: 1, opacity: 1 },
                { translate: '0px 0px', scale: 1, opacity: 1, offset: picked ? 0.4 : 0 },
                { translate: `${dx}px ${dy}px`, scale: 0.15, opacity: 0 },
            ],
            { duration: picked ? 200 : 120, easing: 'ease-in', fill: 'forwards' },
        )
        leave.onfinish = () => Ring.remove()
    }
    /** A button in a ring picked: it pops (the ring may stay, as for Zoom). */
    const popPicked = (Button) => {
        const Item = Button.radialItem ?? Button
        if (!Item.classList?.contains('ring-wheel__item')) return
        Item.classList.remove('is-picked')
        void Item.offsetWidth // (again, if picked again)
        Item.classList.add('is-picked')
        Item.addEventListener('animationend', () => Item.classList.remove('is-picked'), { once: true })
    }

    const doThen = (act) => () => {
        close()
        act()
    }

    // ---- the wheel ----

    /**
     * Opens the wheel over the canvas.
     * @param {{name: string, colour: string, image?: string, icon?: string,
     *     items: ({block: Blockly.BlockSvg} | {icon: string, label: string,
     *     act: () => void})[]}[]} tabs In order.
     * @param {(block: Blockly.BlockSvg) => void} pick Puts a block.
     * @param {{start?: string, back?: () => void}} [options] The tab to
     *     open on, and what Back (top left) goes back to.
     */
    const wheel = (tabs, pick, { start, back } = {}) => {
        close({ keep: true })
        // a press that opened it from a ring ends here: nothing to slide to
        holding = false
        hover(null)
        // each tab in pages of SLOTS, one after the other
        const pages = tabs.flatMap((tab) => {
            const count = Math.max(1, Math.ceil(tab.items.length / SLOTS))
            return Array.from({ length: count }, (_, page) => ({
                tab,
                page,
                count,
                items: tab.items.slice(page * SLOTS, (page + 1) * SLOTS),
            }))
        })
        let at = Math.max(
            0,
            pages.findIndex((page) => page.tab.name === (start ?? lastTab)),
        )

        Menu = el('div', 'wheel-menu')
        Menu.setAttribute('role', 'dialog')
        Menu.setAttribute('aria-label', 'Blocks')
        const Backdrop = el('div', 'wheel-backdrop')
        const Tabs = el('div', 'wheel-tabs')
        const Close = el('button', 'wheel-close', lucide('x', 24))
        Close.type = 'button'
        Close.setAttribute('aria-label', 'Close')
        Close.addEventListener('click', close)
        const Stage = el('div', 'wheel-stage')
        Menu.append(Backdrop, Stage, Tabs, Close)
        if (back) {
            const Back = el('button', 'wheel-back', lucide('back', 24))
            Back.type = 'button'
            Back.setAttribute('aria-label', 'Back')
            Back.title = 'Back'
            Back.addEventListener('click', back)
            Menu.append(Back)
        }
        Canvas.append(Menu)

        /** The size of everything, from the canvas's size. */
        // The wheel sits by the categories down the left, halfway down,
        // with the pages before and after as smaller wheels above and
        // below it, and the block under the pointer shown on its right.
        const measure = () => {
            const box = Canvas.getBoundingClientRect()
            const { width, height } = box
            const column = Column.getBoundingClientRect()
            const edge = (column.width ? column.right - box.left : 0) + 24
            // the wheel and the two smaller ones (0.4 of it) fit top to bottom
            const radius = Math.max(
                110,
                Math.min(230, (height - 24) / 3.7, (width - edge - 360) / 2),
            )
            return {
                width,
                height,
                radius,
                hub: radius * 0.32,
                cx: edge + radius,
                cy: height / 2,
            }
        }

        /** A tab's picture: its category icon, or a Lucide one. */
        const tabIcon = (tab, size) => {
            if (tab.image) {
                const Image = el('img')
                Image.src = tab.image
                Image.alt = ''
                Image.width = size
                Image.height = size
                return Image
            }
            const Icon = el('span', 'wheel-tab-glyph', lucide(tab.icon, size * 0.6))
            Icon.style.width = Icon.style.height = `${size}px`
            return Icon
        }

        /** The tabs and, under the open one, a dot per page. */
        const drawTabs = () => {
            const current = pages[at]
            Tabs.replaceChildren()
            for (const tab of tabs) {
                const open = tab === current.tab
                const Tab = el('button', open ? 'wheel-tab is-open' : 'wheel-tab')
                Tab.type = 'button'
                Tab.style.setProperty('--colour', tab.colour)
                Tab.setAttribute('aria-label', tab.name)
                Tab.setAttribute('aria-pressed', String(open))
                Tab.append(tabIcon(tab, open ? 30 : 36))
                if (open) {
                    Tab.append(el('span', 'wheel-tab-name'))
                    Tab.lastChild.textContent = tab.name
                    if (current.count > 1) {
                        const Dots = el('span', 'wheel-dots')
                        for (let page = 0; page < current.count; page++) {
                            Dots.append(
                                el('i', page === current.page ? 'is-on' : ''),
                            )
                        }
                        Tab.append(Dots)
                    }
                }
                Tab.addEventListener('click', () =>
                    go(pages.findIndex((page) => page.tab === tab)),
                )
                Tabs.append(Tab)
            }
        }

        /**
         * One wheel: wedges round a hub, a white tile in each. The big one
         * lists the page's blocks; a side one is a preview of a page and
         * takes you there.
         */
        const drawWheel = (page, radius, hub, big) => {
            const Wheel = el('div', big ? 'wheel' : 'wheel wheel--side')
            Wheel.style.setProperty('--colour', page.tab.colour)
            Wheel.style.width = Wheel.style.height = `${radius * 2}px`
            const Disc = document.createElementNS(SVG_NS, 'svg')
            Disc.setAttribute('class', 'wheel-disc')
            Disc.setAttribute(
                'viewBox',
                `${-radius} ${-radius} ${radius * 2} ${radius * 2}`,
            )
            const Rim = document.createElementNS(SVG_NS, 'circle')
            Rim.setAttribute('class', 'wheel-rim')
            Rim.setAttribute('r', String(radius - 1))
            Disc.append(Rim)
            Wheel.append(Disc)

            const step = (2 * Math.PI) / SLOTS
            const middle = (hub + radius) / 2 + radius * 0.03
            const tileWidth = radius * 0.6
            const tileHeight = radius * 0.24
            const Slots = []
            for (let index = 0; index < SLOTS; index++) {
                const angle = -Math.PI / 2 + index * step
                const item = page.items[index]
                const Wedge = document.createElementNS(SVG_NS, 'path')
                Wedge.setAttribute(
                    'd',
                    wedgePath(hub, radius - 4, angle - step / 2, angle + step / 2),
                )
                Wedge.setAttribute('class', item ? 'wheel-wedge' : 'wheel-wedge is-empty')
                Disc.append(Wedge)
                if (!item) {
                    continue
                }
                // on the big wheel the rows spread apart, so wide tiles at
                // the top and bottom clear the slanted ones next to them
                const out = big
                    ? index % 4 === 0
                        ? radius * 0.75
                        : index % 2
                          ? radius * 0.6
                          : middle
                    : middle
                const Tile = el('span', 'wheel-tile')
                Tile.style.left = `${radius + Math.cos(angle) * out}px`
                Tile.style.top = `${radius + Math.sin(angle) * out}px`
                Tile.style.setProperty('--delay', `${index * 18}ms`)
                if (item.block) {
                    Tile.append(picture(item.block))
                    // past the caps: greyed, as in the toolbox's block list
                    Tile.classList.toggle('is-full', !fitsCaps(item.block))
                } else {
                    Tile.classList.add('wheel-tile--action')
                    Tile.innerHTML = lucide(item.icon, big ? 24 : 14)
                    if (big) {
                        Tile.append(el('small'))
                        Tile.lastChild.textContent = item.label
                    }
                }
                Wheel.append(Tile)
                Slots.push({
                    item,
                    Wedge,
                    Tile,
                    x: Math.cos(angle) * out,
                    y: Math.sin(angle) * out,
                })
            }

            // the big wheel's hub is a button: a click anywhere in it closes
            const Hub = el(big ? 'button' : 'div', big ? 'wheel-hub wheel-hub--close' : 'wheel-hub')
            Hub.style.width = Hub.style.height = `${hub * 2}px`
            if (big) {
                Hub.type = 'button'
                Hub.setAttribute('aria-label', 'Close')
                Hub.title = 'Close'
                Hub.addEventListener('click', close)
            }
            Wheel.append(Hub)
            return { Wheel, Hub, Slots, tileWidth, tileHeight }
        }

        /**
         * Puts a block's tile as wide as its row of the wheel allows, so
         * its words stay big enough to read: inside the rim, clear of the
         * hub, and on its own half when it has a twin across the wheel (the
         * top and bottom ones span the middle). A block longer than that
         * shows its start and fades out where it is cut off.
         */
        const layTile = ({ Tile, x, y }, svg, radius, hub) => {
            const PAD = 8
            const pictureWidth = Number(svg.getAttribute('width'))
            const height = Number(svg.getAttribute('height')) + PAD
            const far = Math.abs(y) + height / 2
            const rim = Math.sqrt(Math.max(0, (radius - 10) ** 2 - far ** 2))
            let low = -rim
            let high = rim
            if (Math.abs(x) > 1) {
                if (x > 0) low = 6
                else high = -6
                const near = Math.max(0, Math.abs(y) - height / 2)
                if (near < hub + 8) {
                    const clear = Math.sqrt((hub + 8) ** 2 - near ** 2)
                    if (x > 0) low = Math.max(low, clear)
                    else high = Math.min(high, -clear)
                }
            }
            const width = Math.min(pictureWidth + PAD, high - low)
            const left = Math.min(Math.max(x - width / 2, low), high - width)
            const Frame = svg.parentElement
            Frame.style.width = `${width - PAD}px`
            Frame.classList.toggle('is-cropped', pictureWidth + PAD > width + 0.5)
            Tile.style.left = `${radius + left + width / 2}px`
            Tile.style.top = `${radius + y}px`
        }

        let direction = 0
        const draw = () => {
            const page = pages[at]
            lastTab = page.tab.name
            Menu.style.setProperty('--colour', page.tab.colour)
            drawTabs()
            for (const Button of Column.children) {
                Button.classList.toggle('is-open', Button.dataset.tab === page.tab.name)
            }
            const { width, radius, hub, cx, cy } = measure()
            Stage.replaceChildren()

            // the page before, above, and the page after, below
            if (pages.length > 1) {
                const sideRadius = radius * 0.4
                const reach = radius + sideRadius + 6
                const roomy = cy - reach - sideRadius >= -sideRadius * 0.35
                ;[-1, 1].forEach((way) => {
                    const near = pages[(at + way + pages.length) % pages.length]
                    const Side = el(
                        'button',
                        roomy ? 'wheel-side' : 'wheel-side is-compact',
                    )
                    Side.type = 'button'
                    Side.setAttribute(
                        'aria-label',
                        `${way < 0 ? 'Back' : 'Next'}: ${near.tab.name}`,
                    )
                    Side.style.left = `${cx}px`
                    Side.style.top = `${roomy ? cy + way * reach : cy + way * (radius + 30)}px`
                    if (roomy) {
                        const side = drawWheel(near, sideRadius, sideRadius * 0.42, false)
                        Side.append(side.Wheel)
                        Side.side = side
                    }
                    const Arrow = el(
                        'span',
                        'wheel-arrow',
                        lucide(way < 0 ? 'up' : 'down', 26),
                    )
                    Arrow.style.setProperty('--colour', near.tab.colour)
                    Side.append(Arrow)
                    Side.addEventListener('click', () => turn(way))
                    Stage.append(Side)
                })
            }

            const main = drawWheel(page, radius, hub, true)
            main.Wheel.classList.add('wheel--main')
            main.Wheel.style.left = `${cx}px`
            main.Wheel.style.top = `${cy}px`
            if (direction) {
                main.Wheel.style.setProperty('--turn', `${direction * 18}deg`)
            }
            const Preview = el('div', 'wheel-preview wheel-preview--side')
            Preview.style.left = `${cx + radius + 24}px`
            Preview.style.top = `${cy}px`
            Preview.style.maxWidth = `${width - (cx + radius + 24) - 24}px`
            Stage.append(main.Wheel, Preview)

            // pictures are sized once on the page, where they can be measured
            const scale = Math.min(0.66, Math.max(0.5, radius / 390))
            for (const slot of main.Slots) {
                const svg = slot.Tile.querySelector('.radial-block-picture svg')
                if (svg) {
                    fitPicture(svg, Infinity, main.tileHeight, scale)
                    layTile(slot, svg, radius, hub)
                }
            }
            for (const Side of Stage.querySelectorAll('.wheel-side')) {
                const side = Side.side
                for (const svg of side?.Wheel.querySelectorAll('.radial-block-picture svg') ?? []) {
                    fitPicture(svg, side.tileWidth, side.tileHeight, 0.3)
                }
            }

            // over the wheel, the block under the pointer at full size, so
            // every word of it can be read; the hub shows the tab
            const showIn = (slot) => {
                main.Slots.forEach((other) =>
                    other.Wedge.classList.toggle('is-hover', other === slot),
                )
                // the category's icon, a little up, and the X under it
                main.Hub.replaceChildren(
                    slot && !slot.item.block
                        ? el('span', 'wheel-hub-glyph', lucide(slot.item.icon, hub * 0.6))
                        : tabIcon(page.tab, hub * 0.82),
                    el('span', 'wheel-hub-x', lucide('x', Math.round(hub * 0.36))),
                )
                Preview.replaceChildren()
                Preview.classList.toggle('is-hint', !slot)
                if (!slot) {
                    Preview.textContent = page.tab.items.some((item) => item.block)
                        ? 'Point at a block to see it. Click it, or drag it out.'
                        : 'Pick a change.'
                    return
                }
                if (slot.item.block) {
                    const Picture = picture(slot.item.block)
                    Preview.append(Picture)
                    fitPicture(
                        Picture.querySelector('svg'),
                        Math.min(width - (cx + radius + 24) - 48, 720),
                        PREVIEW_ROOM - 16,
                        1,
                    )
                } else {
                    Preview.textContent = slot.item.label
                }
            }
            showIn(null)

            for (const slot of main.Slots) {
                const { item, Wedge, Tile } = slot
                const act = item.block ? () => pick(item.block) : item.act
                const label = item.block ? nameOf(item.block) : item.label
                // the tile is the button; the wedge round it takes the
                // pointer too, so the whole slice is the target
                Tile.setAttribute('role', 'button')
                Tile.setAttribute('tabindex', '0')
                Tile.setAttribute('aria-label', label)
                for (const Target of [Wedge, Tile]) {
                    Target.addEventListener('pointerenter', () => showIn(slot))
                    Target.addEventListener('pointerleave', () => showIn(null))
                    Target.addEventListener('click', act)
                    if (item.block) {
                        Target.addEventListener('pointerdown', (event) =>
                            dragOut(event, Tile.querySelector('svg'), item.block),
                        )
                    }
                }
                Tile.addEventListener('focus', () => showIn(slot))
                Tile.addEventListener('blur', () => showIn(null))
                Tile.addEventListener('keydown', (event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault()
                        act()
                    }
                })
            }
        }

        const go = (index) => {
            direction = index === at ? 0 : index > at ? 1 : -1
            at = (index + pages.length) % pages.length
            draw()
        }
        const turn = (way) => {
            direction = way
            at = (at + way + pages.length) % pages.length
            draw()
        }
        turnPage = turn
        draw()
    }

    /**
     * The clipboard's stacks as a wheel tab, or null when it is empty or
     * `fits` allows none. Each stack is put on the canvas for a moment,
     * with no events, to draw its picture and see where it fits.
     */
    const clipboardTab = (fits) => {
        const items = []
        Blockly.Events.disable()
        try {
            for (const kept of clipboardStacks(workspace)) {
                const { kind, ...state } = kept
                let block = null
                try {
                    block = Blockly.serialization.blocks.append(state, workspace, {
                        recordUndo: false,
                    })
                    // (no ?, like the blocks on the canvas)
                    for (const part of block.getDescendants(false)) {
                        part.getField('info_icon')?.setVisible(false)
                    }
                    Blockly.renderManagement.triggerQueuedRenders(workspace)
                    if (!fits || fits(block)) {
                        const more = block.getNextBlock() ? ' (and the blocks under it)' : ''
                        items.push({
                            block: {
                                state,
                                svgRoot: block.getSvgRoot().cloneNode(true),
                                name: blockName(block) + more,
                            },
                            // (to take it off the clipboard)
                            kept,
                        })
                    }
                } catch {
                    // a stack of blocks this editor does not have
                } finally {
                    block?.dispose(false)
                }
            }
        } finally {
            Blockly.Events.enable()
        }
        return items.length
            ? { name: 'Clipboard', colour: CLIPBOARD_COLOUR, icon: 'clipboard', items }
            : null
    }

    /**
     * A slot by a block: the gap just under it (its next is free) or just
     * over the top of its stack (its previous is free), as {block, side},
     * for a press there, or null.
     * @param {{x: number, y: number}} point In the page.
     */
    const slotAt = (point) => {
        const at = Blockly.utils.svgMath.screenToWsCoordinates(
            workspace,
            new Blockly.utils.Coordinate(point.x, point.y),
        )
        const reach = 46
        let best = null
        for (const block of workspace.getAllBlocks(false)) {
            // (the placeholder itself is no place to add a block by)
            if (block.isShadow() || block.isInsertionMarker?.() || block === Ghost) continue
            // in the empty mouth of a C-shape (If, Repeat, Forever...)
            for (const input of block.inputList) {
                const connection = input.connection
                if (
                    input.type !== Blockly.inputs.inputTypes.STATEMENT ||
                    !connection ||
                    connection.targetBlock()
                ) {
                    continue
                }
                if (
                    at.x >= connection.x - 8 &&
                    at.x <= connection.x + GHOST.w + 40 &&
                    at.y >= connection.y - 6 &&
                    at.y <= connection.y + 34
                ) {
                    return { block, side: 'inside', connection }
                }
            }
            const { left, top, right, bottom } = block.getBoundingRectangleWithoutChildren()
            if (at.x < left - 12 || at.x > Math.max(right, left + GHOST.w) + 12) continue
            const under = at.y - bottom
            if (block.nextConnection && !block.nextConnection.targetBlock() && under >= 0 && under <= reach) {
                if (!best || under < best.gap) best = { block, side: 'after', gap: under }
            }
            const over = top - at.y
            if (block.previousConnection && !block.previousConnection.targetBlock() && over >= 0 && over <= reach) {
                if (!best || over < best.gap) best = { block, side: 'before', gap: over }
            }
        }
        return best && { block: best.block, side: best.side }
    }

    /**
     * An empty socket of `block` (a value input with nothing in it, not a
     * number) at or just by `point`, as a slot, or null.
     */
    const socketAt = (block, point) => {
        const at = Blockly.utils.svgMath.screenToWsCoordinates(
            workspace,
            new Blockly.utils.Coordinate(point.x, point.y),
        )
        for (const input of block.inputList) {
            const connection = input.connection
            if (input.type !== Blockly.inputs.inputTypes.VALUE || !connection || connection.targetBlock()) {
                continue
            }
            if (
                at.x >= connection.x - 14 &&
                at.x <= connection.x + 40 &&
                at.y >= connection.y - 10 &&
                at.y <= connection.y + 28
            ) {
                return { block, side: 'input', connection }
            }
        }
        return null
    }

    /** The last block of a stack (a clipboard stack goes in by its ends). */
    const lastOf = (block) => {
        let last = block
        while (last.getNextBlock()) last = last.getNextBlock()
        return last
    }

    /**
     * Joins `top` (a block or stack just made) over the stack `under`,
     * which stays where it is. Joined the other way round, Blockly moves
     * `under` to `top`, made at the canvas's corner: for a moment the
     * program is somewhere else, and the view, held to where the program
     * is, jumps there (zoomed in, far). So `top` is lined up first.
     */
    const joinAbove = (top, under) => {
        // drawn, so its connections are where they will be
        Blockly.renderManagement.triggerQueuedRenders(workspace)
        const joint = lastOf(top).nextConnection
        const socket = under.previousConnection
        const was = under.getRelativeToSurfaceXY()
        top.moveBy(socket.x - joint.x, socket.y - joint.y)
        joint.connect(socket)
        Blockly.renderManagement.triggerQueuedRenders(workspace)
        // (lined up, `under` has not moved; this is only a safety)
        const now = under.getRelativeToSurfaceXY()
        if (now.x !== was.x || now.y !== was.y) top.moveBy(was.x - now.x, was.y - now.y)
    }

    /**
     * Moves a stack just put on the canvas down until it lies on no other
     * stack: a second block added at the same spot goes under the first,
     * not on it (where both would be marked as lying on each other).
     */
    const moveClear = (block) => {
        Blockly.renderManagement.triggerQueuedRenders(workspace)
        const GAP = 16
        for (let tries = 0; tries < 20; tries++) {
            const own = block.getBoundingRectangle()
            const hit = workspace
                .getTopBlocks(false)
                .filter((other) => other !== block && other !== Ghost && !other.isDisposed())
                .map((other) => other.getBoundingRectangle())
                .filter((r) => own.left < r.right && r.left < own.right && own.top < r.bottom && r.top < own.bottom)
            if (!hit.length) return
            const below = Math.max(...hit.map((r) => r.bottom))
            block.moveBy(0, below + GAP - own.top)
        }
    }

    /** Whether `block` (or the stack it tops) can go in a slot. */
    const slotFits = (slot, block) => {
        // a free spot on the canvas takes any block
        if (slot.side === 'free') return true
        if (slot.side === 'inside' || slot.side === 'input') {
            if (!joinerFor(slot.connection, block)) return false
            // put in between (Insert): what was there goes under it, so
            // its last block must take it
            const under = slot.side === 'inside' ? slot.connection.targetBlock() : null
            if (under?.previousConnection) {
                const own = lastOf(block).nextConnection
                if (!own) return false
                const want = under.previousConnection.getCheck()
                const have = own.getCheck()
                if (want && have && !want.some((type) => have.includes(type))) return false
            }
            return true
        }
        if (slot.side === 'after') {
            return Boolean(joinerFor(slot.block.nextConnection, block))
        }
        const own = lastOf(block).nextConnection
        if (!own) return false
        const want = slot.block.previousConnection.getCheck()
        const have = own.getCheck()
        if (want && have && !want.some((type) => have.includes(type))) return false
        // a step block only goes inside a loop (stepBlocks.js)
        return !stepBlockTypes.has(block.type) || insideLoop(slot.block)
    }

    /** Puts a copy of a block (or a clipboard stack) in a slot. */
    const placeInSlot = (source, slot) => {
        if (!fitsCaps(source)) return sayFull()
        Blockly.Events.setGroup(true)
        try {
            const block = Blockly.serialization.blocks.append(stateOf(source), workspace, {
                recordUndo: true,
            })
            if (slot.side === 'free') {
                block.moveTo(new Blockly.utils.Coordinate(slot.at.x, slot.at.y))
                moveClear(block)
            } else if (slot.side === 'inside') {
                slot.connection.connect(block.previousConnection)
            } else if (slot.side === 'input') {
                slot.connection.connect(block.outputConnection)
            } else if (slot.side === 'after') {
                slot.block.nextConnection.connect(block.previousConnection)
            } else {
                // the block under stays where it was; the new one goes on top
                joinAbove(block, slot.block)
            }
            // (it pulses where it went; it is not left selected)
            leaveUnselected()
            requestAnimationFrame(() => pulse(block))
        } finally {
            Blockly.Events.setGroup(false)
        }
    }

    /** The wheel's tabs, with only the blocks `fits` allows when given. */
    const tabsFor = (fits) => {
        const blockTabs = categories()
            .map((category) => ({
                name: category.name,
                colour: category.colour,
                image: categoryLooks[category.name]?.icon ?? null,
                items: (fits ? category.blocks.filter(fits) : category.blocks).map(
                    (block) => ({ block }),
                ),
            }))
            .filter((tab) => tab.items.length)
        const clipboard = clipboardTab(fits)
        return clipboard ? [...blockTabs, clipboard] : blockTabs
    }

    /** Fit All: the canvas fades out, moves to fit, and fades back in. */
    const fadeToFit = () => {
        const Svg = workspace.getParentSvg()
        const out = Svg.animate([{ opacity: 1 }, { opacity: 0 }], {
            duration: 110,
            easing: 'ease-in',
            fill: 'forwards',
        })
        out.onfinish = () => {
            workspace.zoomToFit()
            out.cancel()
            Svg.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200, easing: 'ease-out' })
        }
    }

    /** Zoom and the minimap; zooming keeps the ring, to zoom again. */
    const viewItems = () => [
        {
            icon: 'tidy',
            label: 'Tidy Up',
            colour: VIEW_COLOUR,
            act: doThen(() => tidyUp()),
        },
        {
            icon: 'zoomIn',
            label: 'Zoom In',
            colour: VIEW_COLOUR,
            act: () => workspace.zoomCenter(1),
        },
        {
            icon: 'fit',
            label: 'Fit All',
            colour: VIEW_COLOUR,
            act: doThen(() => fadeToFit()),
        },
        {
            icon: 'zoomOut',
            label: 'Zoom Out',
            colour: VIEW_COLOUR,
            act: () => workspace.zoomCenter(-1),
        },
        {
            icon: 'map',
            label: 'Minimap',
            colour: VIEW_COLOUR,
            act: doThen(() => document.dispatchEvent(new Event(toggleMinimapEvent))),
        },
        {
            icon: 'collapse',
            label: 'Collapse All',
            colour: VIEW_COLOUR,
            act: doThen(() => setAllCollapsed(true)),
        },
        {
            icon: 'expand',
            label: 'Expand All',
            colour: VIEW_COLOUR,
            act: doThen(() => setAllCollapsed(false)),
        },
        {
            icon: 'trash',
            label: 'Delete All',
            colour: DELETE_COLOUR,
            act: doThen(() => askDeleteAll()),
        },
    ]

    /**
     * Delete All, on View: asks first (are you sure?), then deletes every
     * block and note on the canvas as one undo. The devices stay.
     */
    const askDeleteAll = () => {
        const blocks = workspace.getTopBlocks(false).flatMap((top) => top.getDescendants(false)).filter((block) => !block.isShadow())
        const notes = workspace.getTopComments(false)
        if (!blocks.length && !notes.length) {
            showToast('info', 'Nothing to delete', 'The canvas is already empty.')
            return
        }
        const count = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`
        const what = [blocks.length && count(blocks.length, 'block'), notes.length && count(notes.length, 'note')]
            .filter(Boolean)
            .join(' and ')
        const close = () => Dialog.dispatchEvent(new Event(closePopUpEvent))
        const Cancel = el('button', 'brain-missing-choose')
        Cancel.type = 'button'
        Cancel.textContent = 'Cancel'
        Cancel.addEventListener('click', close)
        const Delete = el('button', 'delete-all-confirm')
        Delete.type = 'button'
        Delete.textContent = 'Delete All'
        Delete.addEventListener('click', () => {
            close()
            Blockly.Events.setGroup(true)
            try {
                for (const top of workspace.getTopBlocks(false)) top.dispose(false)
                for (const note of workspace.getTopComments(false)) note.dispose()
            } finally {
                Blockly.Events.setGroup(false)
            }
            showToast('success', 'Deleted everything', 'Undo brings it back.')
        })
        const Title = el('h2')
        Title.textContent = 'Delete everything?'
        const Words = el('p')
        Words.textContent = `This deletes all ${what} on the canvas. Your devices stay. Undo (the arrow at the top) brings them back.`
        const Buttons = el('div', 'brain-missing-buttons')
        Buttons.append(Cancel, Delete)
        const Dialog = PopUp(Title, Words, Buttons)
        closeOnClickOutside(Dialog)
        getRoot().appendChild(Dialog)
    }

    /** Folds every stack on the canvas up, or opens them all, as one undo. */
    const setAllCollapsed = (collapsed) => {
        Blockly.Events.setGroup(true)
        try {
            for (const block of workspace.getTopBlocks(false)) {
                block.setCollapsed(collapsed)
            }
        } finally {
            Blockly.Events.setGroup(false)
        }
    }

    /** Runs a change to blocks as one undo. */
    const grouped = (change) => () => {
        close()
        Blockly.Events.setGroup(true)
        try {
            change()
        } finally {
            Blockly.Events.setGroup(false)
        }
    }

    // ---- select: the multiselect plugin's mode, with a bar to act on it ----

    let SelectBar = null
    // (the editor's own plugin's set: the bundle may hold another copy of
    // the plugin's module, with its own maps)
    const selection = () =>
        [...(hooks.multiselect?.()?.dragSelection_ ?? [])]
            .map((id) => workspace.getBlockById(id))
            .filter((block) => block && !block.isDisposed())
    /** The selected blocks that are not inside another selected one. */
    const selectionTops = () => {
        const picked = new Set(selection())
        return [...picked].filter((block) => {
            for (let up = block.getParent(); up; up = up.getParent()) {
                if (picked.has(up)) return false
            }
            return true
        })
    }
    /**
     * A pick takes its block and all under it (the blocks after it in its
     * stack, those in its mouths and slots): they move with it. Each of
     * those is lit like the pick, so the whole of what is picked shows.
     */
    const markPicked = () => {
        const lit = new Set()
        if (SelectBar) {
            for (const block of selection()) {
                for (const part of block.getDescendants(false)) {
                    if (part !== block && !part.isShadow()) lit.add(part)
                }
            }
        }
        for (const block of workspace.getAllBlocks(false)) {
            block.getSvgRoot()?.classList.toggle('proto-picked-part', lit.has(block))
        }
    }

    const refreshSelectBar = () => {
        markPicked()
        if (!SelectBar) return
        // every block that goes with the picks, as lit
        const count = new Set(
            selection().flatMap((block) => block.getDescendants(false).filter((part) => !part.isShadow())),
        ).size
        SelectBar.querySelector('.select-bar__count').textContent =
            count === 1 ? '1 block picked' : `${count} blocks picked`
        SelectBar.querySelectorAll('[data-needs-pick]').forEach((Button) => {
            Button.disabled = count === 0
        })
    }
    const stopSelecting = () => {
        if (!SelectBar) return
        const bar = SelectBar
        Canvas.removeEventListener('pointerup', SelectBar.refreshLater, true)
        document.removeEventListener('pointerdown', SelectBar.dragPicks, true)
        SelectBar.remove()
        SelectBar = null
        markPicked()
        workspace.removeChangeListener(refreshSelectBar)
        const controls = hooks.multiselect?.()?.controls_
        // let go of every pick first, so none stays lit, or is picked still
        // the next time (whether the mode is still on or not: a press on
        // the bar takes the focus off the canvas, and the plugin ends the
        // mode then by itself)
        bar.putBack?.()
        if (controls) unpickAll(controls)
        if (controls?.enabled) {
            controls.enabled = false
            controls.disableMultiselect(true)
        }
        // (the plugin does not always take its highlight off)
        for (const block of workspace.getAllBlocks(false)) {
            if (block !== Blockly.getSelected()) block.pathObject?.updateSelected?.(false)
        }
    }

    /** Takes every block (and note) out of the selection. */
    const unpickAll = (controls) => {
        const multiselect = hooks.multiselect?.()
        for (const id of [...(multiselect?.dragSelection_ ?? [])]) {
            const item = workspace.getBlockById(id) ?? workspace.getCommentById(id)
            if (item) controls.updateDraggables_(item)
        }
        Blockly.getFocusManager().focusTree(workspace)
    }

    /**
     * In select mode a press on a block only picks it (clickModes.js keeps
     * the drag from Blockly). A press that moves ends Select and drags:
     * on a picked block, all that is picked moves together; Blockly drags
     * the block pressed (it snaps like any drag) and the other picks follow
     * it, keeping where they were from it, as one undo step. On a block
     * not picked, it is an ordinary drag of that block.
     */
    const dragPicks = (down) => {
        if (!SelectBar || down.button !== 0) return
        const pressedNode = down.target.closest?.('.blocklyBlockCanvas [data-id]')
        if (!pressedNode) return
        // the pick the press is in (the block pressed, or a picked block over it)
        const picked = new Set(selectionTops())
        let lead = null
        for (let node = pressedNode; node && !lead; node = node.parentElement?.closest('[data-id]')) {
            const block = workspace.getBlockById(node.dataset.id)
            if (picked.has(block)) lead = block
        }
        const onMove = (move) => {
            if (Math.hypot(move.clientX - down.clientX, move.clientY - down.clientY) < 5) return
            stop()
            const followers = lead ? [...picked].filter((block) => block !== lead) : []
            stopSelecting()
            dragLocks.delete(workspace)
            const leadFrom = lead?.getRelativeToSurfaceXY()
            const undoMark = workspace.getUndoStack().length
            const from = new Map(followers.map((block) => [block, block.getRelativeToSurfaceXY()]))
            // all of it one undo step: Blockly's drag of the lead and the
            // others' moves (and their coming out of their stacks) share the
            // drag's event group, taken once Blockly has started it
            let group = null
            const joinDrag = () => {
                if (group) return
                group = Blockly.Events.getGroup() || (Blockly.Events.setGroup(true), Blockly.Events.getGroup())
                Blockly.Events.setGroup(group)
                for (const block of followers) {
                    if (block.getParent()) block.unplug(false)
                }
            }
            // the press again, where it began, now that Blockly may have it;
            // the pointer's next moves carry the drag on
            document.elementFromPoint(down.clientX, down.clientY)?.dispatchEvent(
                new PointerEvent('pointerdown', {
                    bubbles: true,
                    cancelable: true,
                    composed: true,
                    clientX: down.clientX,
                    clientY: down.clientY,
                    button: 0,
                    buttons: 1,
                    pointerId: move.pointerId,
                    pointerType: move.pointerType,
                    isPrimary: true,
                }),
            )
            if (!followers.length) return
            // the others follow the lead block wherever Blockly puts it
            const follow = (final) => {
                if (lead.isDisposed()) return
                joinDrag()
                const at = lead.getRelativeToSurfaceXY()
                const dx = at.x - leadFrom.x
                const dy = at.y - leadFrom.y
                Blockly.Events.setGroup(group)
                for (const [block, start] of from) {
                    // one the drop has joined to a block (the lead dropped
                    // on top of it, say) stays as it is joined
                    if (block.isDisposed() || block.getParent()) continue
                    const now = block.getRelativeToSurfaceXY()
                    try {
                        block.moveBy(start.x + dx - now.x, start.y + dy - now.y)
                    } catch {
                        // (a block Blockly will not move now is left)
                    }
                }
                Blockly.Events.setGroup(false)
                if (final) {
                    for (const block of from.keys()) if (!block.isDisposed()) block.bringToFront?.()
                    // one undo step for the whole drag: Blockly records its
                    // drag of the lead with no event group, and fires events
                    // a moment late, so once they are in, everything
                    // recorded since the drag began is put in one
                    setTimeout(() => {
                        const whole = Blockly.utils.idGenerator.genUid()
                        for (const event of workspace.getUndoStack().slice(undoMark)) event.group = whole
                    }, 60)
                }
            }
            let frame = 0
            const tick = () => {
                follow(false)
                frame = requestAnimationFrame(tick)
            }
            frame = requestAnimationFrame(tick)
            const end = () => {
                document.removeEventListener('pointerup', end, true)
                document.removeEventListener('pointercancel', end, true)
                cancelAnimationFrame(frame)
                // after Blockly has dropped (and maybe snapped) the lead
                setTimeout(() => follow(true), 0)
            }
            document.addEventListener('pointerup', end, true)
            document.addEventListener('pointercancel', end, true)
        }
        const stop = () => {
            document.removeEventListener('pointermove', onMove, true)
            document.removeEventListener('pointerup', stop, true)
        }
        document.addEventListener('pointermove', onMove, true)
        document.addEventListener('pointerup', stop, true)
    }
    /**
     * Select mode: a tap on a block picks it or lets it go, a drag on the
     * canvas picks every block in its box; picked blocks drag together.
     * A bar over the canvas counts them and copies or deletes them.
     */
    const startSelecting = (first) => {
        const controls = hooks.multiselect?.()?.controls_
        if (!controls) {
            showToast('info', 'Select is not on in this editor')
            return
        }
        close()
        stopSelecting()
        controls.enabled = true
        controls.enableMultiselect(true)
        // A box picks what is in it and lets go of nothing: the box tool
        // does not know of picks made by a tap (or the block Select began
        // on), takes them for new when the box passes over, and the plugin
        // would then toggle them off.
        controls.dragSelect_?.setSettings?.({ multiSelectToggling: false })
        const update = controls.updateDraggables_
        let boxing = false
        controls.dragSelect_?.subscribe?.('dragstart', () => (boxing = true))
        controls.dragSelect_?.subscribe?.('callback', () => (boxing = false))
        controls.updateDraggables_ = function (item) {
            if (boxing && item && hooks.multiselect?.()?.dragSelection_?.has(item.id)) return
            return update.call(this, item)
        }
        // The plugin keeps the block last selected before the mode and picks
        // it on the next selection change, which would take the first pick
        // back off (seen on a touch screen, where that change comes later).
        controls.lastSelectedElement_ = null
        if (first) {
            controls.updateDraggables_(first)
        }
        SelectBar = el('div', 'select-bar')
        SelectBar.setAttribute('role', 'toolbar')
        SelectBar.putBack = () => {
            controls.updateDraggables_ = update
        }
        SelectBar.append(
            el('span', 'select-bar__hint', lucide('select', 18)),
            el('span', 'select-bar__count'),
        )
        SelectBar.querySelector('.select-bar__hint').append(
            ' Tap blocks, or drag a box round them',
        )
        const action = (icon, label, act, needsPick = true) => {
            const Button = el('button', `select-bar__button select-bar__button--${icon}`, lucide(icon, 18))
            Button.type = 'button'
            Button.append(label)
            if (needsPick) Button.dataset.needsPick = 'true'
            Button.addEventListener('click', act)
            SelectBar.append(Button)
        }
        action(
            'selectAll',
            'Select All',
            () => {
                const picked = new Set(selection())
                for (const block of workspace.getTopBlocks(false)) {
                    if (!picked.has(block)) controls.updateDraggables_(block)
                }
                refreshSelectBar()
            },
            false,
        )
        action('clipboard', 'Copy to Clipboard', () => {
            const kept = selectionTops()
            if (copyToClipboard(workspace, kept)) {
                showToast('success', 'On the clipboard', 'Find it under Clipboard on the left.')
                greyColumn()
            }
            stopSelecting()
        })
        action('trash', 'Delete', () => {
            const doomed = selectionTops()
            stopSelecting()
            // one undo step for all of them (checkAndDelete would make a
            // step of each, and heal each stack, keeping what was under)
            Blockly.Events.setGroup(true)
            try {
                for (const block of doomed) {
                    // (no heal: a pick is its block and all under it)
                    if (!block.isDisposed()) block.dispose(false, true)
                }
            } finally {
                Blockly.Events.setGroup(false)
            }
        })
        action('x', 'Done', stopSelecting, false)
        Canvas.append(SelectBar)
        SelectBar.dragPicks = dragPicks
        document.addEventListener('pointerdown', dragPicks, true)
        workspace.addChangeListener(refreshSelectBar)
        // a box drawn by the plugin picks blocks without a Blockly event
        SelectBar.refreshLater = () => setTimeout(refreshSelectBar, 50)
        Canvas.addEventListener('pointerup', SelectBar.refreshLater, true)
        refreshSelectBar()
    }

    /**
     * A wedge that opens an arc of `children`; with only one, that one
     * sits on the ring itself (an arc of one is a tap for nothing).
     * @param {RingItem} group The wedge (icon, label, colour).
     * @param {RingItem[]} children Its buttons.
     */
    const groupOf = (group, children) =>
        children.length > 1 ? [{ ...group, children }] : children

    /**
     * A block's ring, grouped by what is done: Add (a block over or under
     * it, a note), Copy, Delete, View, then Select, Turn Off and Help.
     */
    const blockChanges = (block) => {
        const off = block.hasDisabledReason(Blockly.constants.MANUALLY_DISABLED)
        const note = {
            icon: 'note',
            label: 'Note',
            // the gold of Note in the categories
            colour: NOTE_COLOUR,
            // by the block on the side nearest the ring's middle,
            // already linked to it
            act: () => {
                const middle = ringMiddle()
                close()
                editNote(
                    addNoteBy(
                        workspace,
                        block,
                        Blockly.utils.svgMath.screenToWsCoordinates(
                            workspace,
                            new Blockly.utils.Coordinate(middle.x, middle.y),
                        ),
                    ),
                )
            },
        }
        const copy = {
            icon: 'copy',
            label: 'Copy',
            act: doThen(() => {
                const made = Blockly.clipboard.paste(block.toCopyData(), workspace)
                if (made) {
                    leaveUnselected()
                    pulse(made)
                } else if (!fitsCaps(block)) {
                    // (Blockly pastes nothing past the caps)
                    sayFull()
                }
            }),
        }
        const toClipboard = {
            icon: 'clipboard',
            label: 'Clipboard',
            colour: CLIPBOARD_COLOUR,
            act: doThen(() => {
                if (copyToClipboard(workspace, [block])) {
                    showToast('success', 'On the clipboard', 'Find it under Clipboard on the left.')
                    greyColumn()
                }
            }),
        }
        // the block alone: the blocks under it move up into its place
        const deleteBlock = {
            icon: 'trash',
            label: block.getNextBlock() ? 'Block' : 'Delete',
            colour: DELETE_COLOUR,
            act: doThen(() => {
                Blockly.Events.setGroup(true)
                block.checkAndDelete()
                Blockly.Events.setGroup(false)
            }),
        }
        // this block and every block under it, as one undo step (the
        // blocks above it stay); only when there are blocks under it
        const deleteStack = block.getNextBlock()
            ? [
                  {
                      icon: 'trash',
                      label: 'Stack',
                      colour: DELETE_COLOUR,
                      act: doThen(() => {
                          Blockly.Events.setGroup(true)
                          try {
                              if (!block.isDisposed()) block.dispose(false, true)
                          } finally {
                              Blockly.Events.setGroup(false)
                          }
                      }),
                  },
              ]
            : []
        const collapse = {
            icon: block.isCollapsed() ? 'expand' : 'collapse',
            label: block.isCollapsed() ? 'Expand' : 'Collapse',
            act: grouped(() => block.setCollapsed(!block.isCollapsed())),
        }
        // where a block has slots, they can sit in its line or under it
        const inputs =
            !block.isCollapsed() &&
            block.inputList.some((input) => input.type === Blockly.inputs.inputTypes.VALUE)
                ? [
                      {
                          icon: 'inputs',
                          // (short, for the small arc; the icon shows the swap)
                          label: 'Inputs',
                          act: grouped(() => block.setInputsInline(!block.getInputsInline())),
                      },
                  ]
                : []
        return [
            ...groupOf({ icon: 'plus', label: 'Add', colour: PLACEHOLDER_COLOUR }, [...insertItems(block), note]),
            ...groupOf({ icon: 'copy', label: 'Copy' }, [copy, toClipboard]),
            ...groupOf({ icon: 'trash', label: 'Delete', colour: DELETE_COLOUR }, [deleteBlock, ...deleteStack]),
            ...groupOf({ icon: 'eye', label: 'View' }, [
                collapse,
                ...inputs,
                // its lines in the Code tab, marked
                ...(hooks.showCode
                    ? [{ icon: 'code', label: 'Code', act: doThen(() => hooks.showCode(block)) }]
                    : []),
            ]),
            {
                icon: 'select',
                label: 'Select',
                act: () => startSelecting(block),
            },
            {
                icon: 'power',
                label: off ? 'Turn On' : 'Turn Off',
                act: doThen(() => toggleBlockDisabled(block)),
            },
            {
                icon: 'help',
                label: 'Help',
                colour: HELP_COLOUR,
                act: doThen(() =>
                    document.dispatchEvent(
                        new CustomEvent(openCheatSheetDrawerEvent, {
                            detail: { blockName: block.type },
                        }),
                    ),
                ),
            },
        ]
    }

    /**
     * The categories in a ring at Add Block; each opens the block wheel on
     * itself, with the others as its tabs. A block goes in the middle of
     * the canvas on screen, or into `slot` (only blocks that fit it show).
     */
    const categoriesMenu = (slot = null) => {
        const tabs = tabsFor(slot && ((block) => slotFits(slot, block)))
        if (!tabs.length) {
            close()
            showToast('info', 'No block fits there')
            return
        }
        const pick = (block) => {
            close()
            if (slot) {
                placeInSlot(block, slot)
                return
            }
            placeMiddle(block)
        }
        const show = () =>
            ring(
                [
                    ...tabs.map((tab) => ({
                        image: tab.image,
                        icon: tab.image ? undefined : tab.icon,
                        label: tab.name,
                        colour: tab.colour,
                        opens: true,
                        // (Add Block, pressed again, is the way back here)
                        act: () => {
                            openedBy?.classList.remove('is-open')
                            wheel(tabs, pick, { start: tab.name })
                        },
                    })),
                    // a note on its own, in the middle of the canvas on screen
                    ...(slot
                        ? []
                        : [
                              {
                                  icon: 'note',
                                  label: 'Note',
                                  colour: NOTE_COLOUR,
                                  act: doThen(() => addNote(workspace).select?.()),
                              },
                          ]),
                ],
                { icon: 'x', label: 'Close', act: close },
            )
        show()
    }

    /** Puts a block in the middle of the canvas on screen. */
    const placeMiddle = (block) => {
        press = middleOfCanvas()
        place(block, null)
        ripple(press)
    }

    /** The middle of the canvas on screen, in the page, a little apart each time. */
    let added = 0
    const middleOfCanvas = () => {
        const box = Canvas.getBoundingClientRect()
        const step = (added++ % 6) * 24
        return { x: box.left + box.width / 2 - 80 + step, y: box.top + box.height / 2 - 40 + step }
    }

    // a click just over or under a block: a ghost there, and Add Block
    // A click just over or under a block: no ring. A ghost shows where a
    // block will go, and the block panel opens on the category of the
    // block by it, with only what fits there; a click on one puts it in.
    const slotMenu = (slot) => {
        const tabs = tabsFor((block) => slotFits(slot, block))
        if (!tabs.length) {
            close()
            showToast('info', 'No block fits there')
            return
        }
        const own = slot.block ? blockEntries[slot.block.type]?.category?.name : null
        const start = [own, lastTab].find((name) => tabs.some((tab) => tab.name === name)) ?? tabs[0].name
        showGhost(slot)
        blockGrid(tabs, (block) => {
            close()
            placeInSlot(block, slot)
        }, start, true)
    }

    /**
     * Opens a note's words for typing. Otherwise they cannot be pressed
     * (styles.css): a press on them moves the note, and a tap opens its
     * ring, as on a block. They close again when the typing stops.
     */
    const editNote = (note) => {
        const root = note.getSvgRoot()
        const Words = root.querySelector('textarea')
        if (!Words) return
        note.setCollapsed?.(false)
        root.classList.add('protoNoteEditing')
        Words.addEventListener('blur', () => root.classList.remove('protoNoteEditing'), { once: true })
        Words.focus({ preventScroll: true })
        Words.setSelectionRange(Words.value.length, Words.value.length)
    }

    /**
     * Link on a note's ring: the next tap on a block links the note to it.
     * A tap anywhere else leaves the note as it was.
     */
    const pickLinkFor = (note) => {
        const root = note.getSvgRoot()
        root.classList.add('protoNoteLinking')
        showToast('info', 'Tap a block to link this note to it')
        const onPick = (event) => {
            document.removeEventListener('pointerdown', onPick, true)
            root.classList.remove('protoNoteLinking')
            if (note.isDeadOrDying()) return
            let block = workspace.getBlockById(event.target.closest?.('[data-id]')?.dataset.id)
            while (block?.isShadow()) block = block.getParent()
            if (!block || !Canvas.contains(event.target)) return
            // (the tap only links: no ring, no drag)
            event.preventDefault()
            event.stopPropagation()
            Blockly.Events.setGroup(true)
            linkNote(workspace, note, block)
            Blockly.Events.setGroup(false)
        }
        document.addEventListener('pointerdown', onPick, true)
    }

    // a tap on a note: write in it, link it, take its link off, copy or delete it
    const noteMenu = (note) =>
        ring(
            [
                {
                    icon: 'pencil',
                    label: 'Edit Text',
                    act: doThen(() => editNote(note)),
                },
                {
                    icon: 'link',
                    label: noteLinked(workspace, note) ? 'Relink' : 'Link',
                    act: doThen(() => pickLinkFor(note)),
                },
                ...(noteLinked(workspace, note)
                    ? [
                          {
                              icon: 'unlink',
                              label: 'Disconnect',
                              act: doThen(() => unlinkNote(workspace, note)),
                          },
                      ]
                    : []),
                {
                    icon: 'copy',
                    label: 'Duplicate',
                    act: doThen(() => {
                        const copy = Blockly.clipboard.paste(note.toCopyData(), workspace)
                        copy?.select?.()
                    }),
                },
                {
                    icon: 'trash',
                    label: 'Delete',
                    colour: DELETE_COLOUR,
                    act: doThen(() => {
                        Blockly.Events.setGroup(true)
                        note.dispose()
                        Blockly.Events.setGroup(false)
                    }),
                },
            ],
            { icon: 'x', label: 'Close', act: close },
        )

    // A click on a note (a press that did not move) opens its ring, but
    // not on its text while it is being written (editNote), its own icons
    // or its resize corner. Blockly reports no click for a note, so the
    // page's own presses are watched.
    const NOT_FOR_RING =
        'textarea, .blocklyDeleteIcon, .blocklyFoldoutIcon, .blocklyResizeHandle'
    let noteDown = null
    const onNoteDown = (event) => {
        const on = event.target.closest?.('.blocklyComment')
        noteDown =
            isOn() && on && Canvas.contains(on) && !event.target.closest(NOT_FOR_RING)
                ? { x: event.clientX, y: event.clientY, on }
                : null
    }
    const onNoteUp = (event) => {
        const down = noteDown
        noteDown = null
        if (!down || SelectBar) {
            return
        }
        if (Math.hypot(event.clientX - down.x, event.clientY - down.y) > 4) {
            return // dragged
        }
        const note = workspace
            .getTopComments(false)
            .find((comment) => comment.getSvgRoot() === down.on)
        if (note) {
            anchor = { x: event.clientX, y: event.clientY }
            noteMenu(note)
        }
    }
    document.addEventListener('pointerdown', onNoteDown, true)

    // A number being typed into a slot (its editor open) gets an Add Block
    // button by it: a block in that slot instead of the number (a
    // variable, a sum...), from the block panel.
    let FieldAdd = null
    let fieldWatch = 0
    const dropFieldAdd = () => {
        clearInterval(fieldWatch)
        FieldAdd?.remove()
        FieldAdd = null
    }
    let pressedField = null
    const onFieldDown = (event) => {
        pressedField = null
        if (!isOn() || FieldAdd?.contains(event.target)) return
        const field = event.target.closest?.('.blocklyEditableField, .blocklyEditableText')
        if (!field || !Canvas.contains(field)) return
        const block = workspace.getBlockById(field.closest('[data-id]')?.dataset.id)
        const connection = block?.isShadow() && block.outputConnection?.targetConnection
        if (connection) pressedField = { field, connection }
    }
    const onFieldUp = () => {
        const pressed = pressedField
        pressedField = null
        if (!pressed) return
        // (on a touch screen, Add Block is a key on the number pad)
        if (usesNumberPad()) return
        // (the editor opens just after the press ends)
        setTimeout(() => {
            if (Blockly.WidgetDiv.isVisible()) showFieldAdd(pressed)
        }, 60)
    }
    // the number pad's own key, across its top: Add Block in that slot
    setNumberPadKey((field) => {
        if (!isOn()) return null
        const block = field.getSourceBlock?.()
        const connection = block?.isShadow() && block.outputConnection?.targetConnection
        if (!connection) return null
        const Picture = placeholderPicture()
        return {
            label: 'Add Block',
            picture: Picture,
            shown: () => fitPicture(Picture.querySelector('svg'), Infinity, Infinity, 1),
            act: () => {
                Blockly.WidgetDiv.hide()
                slotMenu({ block: connection.getSourceBlock(), side: 'input', connection })
            },
        }
    })
    const showFieldAdd = ({ field, connection }) => {
        dropFieldAdd()
        const box = Canvas.getBoundingClientRect()
        const at = field.getBoundingClientRect()
        FieldAdd = el('button', 'field-add-button')
        FieldAdd.type = 'button'
        FieldAdd.setAttribute('aria-label', 'Add Block')
        FieldAdd.append(placeholderPicture())
        // under the number, or over it near the bottom of the canvas
        const below = at.bottom - box.top + 44 < box.height
        FieldAdd.style.left = `${at.left - box.left}px`
        FieldAdd.style.top = below ? `${at.bottom - box.top + 8}px` : `${at.top - box.top - 44}px`
        FieldAdd.addEventListener('pointerdown', (event) => event.preventDefault())
        FieldAdd.addEventListener('click', () => {
            dropFieldAdd()
            Blockly.WidgetDiv.hide()
            slotMenu({ block: connection.getSourceBlock(), side: 'input', connection })
        })
        Canvas.append(FieldAdd)
        fitPicture(FieldAdd.querySelector('svg'), Infinity, Infinity, workspace.scale)
        // it goes when the editor does
        fieldWatch = setInterval(() => {
            if (!Blockly.WidgetDiv.isVisible()) dropFieldAdd()
        }, 150)
    }
    // A block's warning sign opens the Issues drawer with that block's
    // issues first and marked, in place of Blockly's yellow bubble.
    // (a sign is small to press with a finger: a press this near it counts;
    // less on its right, where the block's own words begin)
    const WARNING_REACH = 14
    const WARNING_REACH_RIGHT = 6
    const warningNear = ({ clientX: x, clientY: y }) =>
        [...Canvas.querySelectorAll('.blocklyBlockCanvas .blocklyWarningIcon')].find((sign) => {
            const box = sign.getBoundingClientRect()
            return (
                box.width &&
                x >= box.left - WARNING_REACH &&
                x <= box.right + WARNING_REACH_RIGHT &&
                y >= box.top - WARNING_REACH &&
                y <= box.bottom + WARNING_REACH
            )
        }) ?? null
    const onWarningDown = (event) => {
        if (!isOn() || event.button !== 0) return
        // (not a press on a menu or the pad over the canvas)
        if (event.target.closest?.('.radial-menu, .block-grid, .number-pad, .box-number-pad, .canvas-categories')) return
        // (nor on what lies over the canvas, a pop-up or a dropdown: a sign
        // under it is found by where the press is, and was taken as pressed)
        if (!Canvas.contains(event.target)) return
        const sign = event.target.closest?.('.blocklyWarningIcon') ?? warningNear(event)
        if (!sign || !Canvas.contains(sign)) return
        event.preventDefault()
        event.stopPropagation()
        const block = workspace.getBlockById(sign.closest('[data-id]')?.dataset.id)
        if (!block) return
        close()
        // the drawer marks them, and keeps them first, until another is pressed
        hooks.revealIssues?.(block.id)
    }
    document.addEventListener('pointerdown', onWarningDown, true)
    document.addEventListener('pointerdown', onFieldDown, true)
    document.addEventListener('pointerup', onFieldUp, true)

    // Right-click is off while the menu is on: everything its menus had is
    // in the rings, the View ring and the Select bar.
    const noRightClick = (event) => {
        if (isOn() && (event.type === 'contextmenu' || event.button === 2)) {
            event.preventDefault()
            event.stopPropagation()
        }
    }
    for (const type of ['pointerdown', 'pointerup', 'mousedown', 'contextmenu']) {
        Canvas.addEventListener(type, noRightClick, true)
    }
    // A long press on a touch screen opens Blockly's menu with no
    // right-click to stop: its menus (the canvas's, a block's, a note's)
    // do not open on this canvas while the menu is on.
    const menuOwners = [
        Blockly.WorkspaceSvg.prototype,
        Blockly.BlockSvg.prototype,
        Blockly.comments?.RenderedWorkspaceComment?.prototype,
    ].filter(Boolean)
    const ownMenus = menuOwners.map((owner) => owner.showContextMenu)
    menuOwners.forEach((owner, index) => {
        const showMenu = ownMenus[index]
        owner.showContextMenu = function (event) {
            const on = this === workspace || this.workspace === workspace
            if (on && isOn()) return
            return showMenu.call(this, event)
        }
    })
    document.addEventListener('pointerup', onNoteUp, true)

    /**
     * Above and Below, on Add's arc: the Add Block placeholder goes in just
     * over or under the block, the blocks round it make room, and the panel
     * opens with what fits there. None for a block that plugs into a slot
     * (it has no over or under).
     */
    const insertItems = (block) => {
        const children = []
        if (block.previousConnection) {
            const holder = block.previousConnection.targetConnection
            children.push({
                icon: 'above',
                label: 'Above',
                colour: PLACEHOLDER_COLOUR,
                // between it and what it hangs from, or on top of its stack
                act: doThen(() =>
                    slotMenu(holder ? { side: 'inside', block, connection: holder } : { side: 'before', block }),
                ),
            })
        }
        if (block.nextConnection) {
            const next = block.nextConnection
            children.push({
                icon: 'below',
                label: 'Below',
                colour: PLACEHOLDER_COLOUR,
                // between it and the block under it, or at the end
                act: doThen(() =>
                    slotMenu(next.targetBlock() ? { side: 'inside', block, connection: next } : { side: 'after', block }),
                ),
            })
        }
        return children
    }

    // a click on a block: what can be done to it
    const blockMenu = (block) => {
        ring(blockChanges(block), { icon: 'x', label: 'Close', act: close }, { scale: 0.75 })
        ringBlock = block
    }

    // ---- stacks lying on each other ----
    // No stack is left lying on another: it slides off, with a trail of
    // arrows that fades, as one undo step. Where each goes is
    // stackLayout.js's: in one move, to the nearest place where it lies on
    // nothing, rather on screen than off it.
    //   - a stack just dropped by a drag moves (not what it was dropped
    //     on); only when its nearest clear place is far (FAR_PX) does it
    //     go back along the way it was dragged instead;
    //   - any other overlap (a stack grew, opened, was pasted): the
    //     smaller stack moves.
    // (Checked after each change, not during a drag: Blockly's own
    // snapping shows there. Only with the simplified menu on.)
    const SLIDE_MS = 320
    /** A dropped stack's nearest clear place further than this, on screen, is far. */
    const FAR_PX = 160
    let overlapTimer = 0
    let sliding = false
    /** Where the stack being dragged has been (workspace units), and the one just dropped. */
    let dragPath = null
    let dropped = null
    /** The undo step of the change that made the overlap: a slide joins it. */
    let causeGroup = ''

    const stacks = () =>
        workspace
            .getTopBlocks(false)
            .filter((block) => !block.isDisposed() && block !== Ghost && block.getSvgRoot()?.isConnected)
    // each stack as its blocks' own outlines, not one box round the stack:
    // a wide block over narrow ones leaves room beside them, where another
    // stack can lie without being on it
    const outlinesOf = (top) =>
        top
            .getDescendants(false)
            .filter((block) => !block.isShadow())
            .flatMap(outlineOf)
    /** One block's outline: a block with a mouth is its arms only (stackLayout.js). */
    const outlineOf = (block) => {
        const { left, right, top, bottom } = block.getBoundingRectangleWithoutChildren()
        const mouths = block.isCollapsed()
            ? []
            : block.inputList
                  .filter((input) => input.type === Blockly.inputs.inputTypes.STATEMENT && input.connection)
                  .map((input) => {
                      const inside = input.connection.targetBlock()
                      if (inside) {
                          const box = inside.getBoundingRectangle()
                          return { left: box.left, top: box.top, bottom: box.bottom }
                      }
                      // (empty: a gap the height of a short block)
                      return { left: input.connection.x - 8, top: input.connection.y, bottom: input.connection.y + 24 }
                  })
        return blockBoxes({ left, right, top, bottom }, mouths)
    }
    /** The part of the canvas on screen, right of the categories (workspace units). */
    const viewBox = () => {
        const view = workspace.getMetricsManager().getViewMetrics(true)
        const column = Column?.getBoundingClientRect()
        const canvas = Canvas.getBoundingClientRect()
        const covered = column?.width ? Math.max(0, column.right - canvas.left) / workspace.scale : 0
        return { left: view.left + covered, right: view.left + view.width, top: view.top, bottom: view.top + view.height }
    }

    /** A trail of arrows along a stack's way, from its middle, fading after it has gone. */
    const trail = (top, way) => {
        const length = Math.hypot(way.x, way.y)
        if (length < 6) return
        const box = top.getBoundingRectangle()
        const x0 = (box.left + box.right) / 2
        const y0 = (box.top + box.bottom) / 2
        const angle = (Math.atan2(way.y, way.x) * 180) / Math.PI
        // (the same size on screen at any zoom)
        const size = 1 / workspace.scale
        const Trail = Blockly.utils.dom.createSvgElement('g', { class: 'stack-slide-trail' }, workspace.getCanvas())
        const count = Math.max(2, Math.min(9, Math.round((length * workspace.scale) / 34)))
        for (let i = 0; i < count; i++) {
            const t = (i + 0.5) / count
            const Arrow = Blockly.utils.dom.createSvgElement(
                'path',
                {
                    d: 'M -6 -8 L 4 0 L -6 8',
                    transform: `translate(${x0 + way.x * t} ${y0 + way.y * t}) rotate(${angle}) scale(${size})`,
                },
                Trail,
            )
            Arrow.style.animationDelay = `${Math.round((SLIDE_MS * t) / 2)}ms`
        }
        setTimeout(() => Trail.remove(), SLIDE_MS + 1600)
    }

    /**
     * Slides the stacks by their moves, then sets them there in the same
     * undo step as what made them lie on each other: one Undo takes back
     * both (and redo does both again).
     */
    const slide = (moves, group) => {
        const list = [...moves].filter(([top]) => !top.isDisposed())
        if (!list.length) return
        sliding = true
        const starts = list.map(([top]) => top.getRelativeToSurfaceXY())
        const put = (fraction) =>
            list.forEach(([top, way], i) => {
                if (!top.isDisposed()) {
                    top.moveTo(new Blockly.utils.Coordinate(starts[i].x + way.x * fraction, starts[i].y + way.y * fraction))
                }
            })
        list.forEach(([top, way]) => trail(top, way))
        const began = performance.now()
        const step = (now) => {
            const k = Math.min(1, (now - began) / SLIDE_MS)
            if (k < 1) {
                Blockly.Events.disable()
                try {
                    put(1 - (1 - k) ** 3)
                } finally {
                    Blockly.Events.enable()
                }
                requestAnimationFrame(step)
                return
            }
            // (back to the start quietly, then there for real: one undo)
            Blockly.Events.disable()
            try {
                put(0)
            } finally {
                Blockly.Events.enable()
            }
            Blockly.Events.setGroup(group || true)
            try {
                put(1)
            } finally {
                Blockly.Events.setGroup(false)
            }
            sliding = false
        }
        requestAnimationFrame(step)
    }

    const resolveOverlaps = () => {
        overlapTimer = 0
        const drop = dropped
        dropped = null
        const group = causeGroup
        causeGroup = ''
        if (!isOn() || sliding || workspace.isDragging?.()) return
        const tops = stacks()
        const layout = tops.map((top) => ({ id: top.id, boxes: outlinesOf(top) }))
        const view = viewBox()
        const moves = new Map()
        // a stack just dropped: it moves, to its nearest clear place, or
        // back along its way when that is far
        const block = drop && workspace.getBlockById(drop.id)
        if (block && !block.getParent() && block !== Ghost) {
            const own = layout.find((s) => s.id === block.id)
            const now = block.getRelativeToSurfaceXY()
            const way = dropMove(
                own.boxes,
                layout.filter((s) => s !== own).flatMap((s) => s.boxes),
                {
                    path: drop.points.map((point) => ({ x: point.x - now.x, y: point.y - now.y })),
                    far: FAR_PX / workspace.scale,
                    view,
                },
            )
            if (way.x || way.y) moves.set(block.id, way)
            else moves.set(block.id, { x: 0, y: 0 })
        }
        const plan = planLayout(layout, { moves, view })
        slide(new Map([...plan].map(([id, way]) => [workspace.getBlockById(id), way]).filter(([top]) => top)), group)
    }

    const onOverlapChange = (event) => {
        if (event.type === Blockly.Events.BLOCK_DRAG) {
            if (event.isStart) {
                const block = workspace.getBlockById(event.blockId)
                dragPath = block ? { id: event.blockId, points: [block.getRelativeToSurfaceXY()] } : null
            } else {
                dropped = dragPath
                dragPath = null
            }
        } else if (event.isUiEvent) {
            return
        }
        // (an undo or redo puts things back as they were: a slide then
        // would wipe out what is left to redo)
        if (event.recordUndo === false) return
        if (sliding || workspace.isDragging?.()) return
        if (event.group) causeGroup = event.group
        clearTimeout(overlapTimer)
        overlapTimer = setTimeout(resolveOverlaps, 80)
    }
    // the way the stack being dragged goes, move by move
    const onDragMove = () => {
        if (!dragPath || !workspace.isDragging?.()) return
        const block = workspace.getBlockById(dragPath.id)
        if (!block) return
        const point = block.getRelativeToSurfaceXY()
        const last = dragPath.points[dragPath.points.length - 1]
        if (!last || Math.hypot(point.x - last.x, point.y - last.y) > 2) {
            dragPath.points.push({ x: point.x, y: point.y })
        }
    }
    document.addEventListener('pointermove', onDragMove, true)
    workspace.addChangeListener(onOverlapChange)

    // A block that has been moved is not left selected: when a drag ends,
    // the selection (and its outline) goes, and the canvas takes the
    // focus. (Not in Select, whose picks are meant to stay picked.)
    /** Nothing selected: the canvas itself takes the focus. */
    const leaveUnselected = () => Blockly.getFocusManager().focusNode(workspace)

    const deselectAfterDrag = (event) => {
        if (event.type !== Blockly.Events.BLOCK_DRAG || event.isStart) return
        if (SelectBar) return
        requestAnimationFrame(() => {
            if (workspace.isDragging?.() || SelectBar) return
            // (the canvas itself: giving the focus to its tree would hand
            // it back to the block last focused, selecting it again; and
            // Blockly 12's setSelected(null) throws)
            leaveUnselected()
        })
    }
    workspace.addChangeListener(deselectAfterDrag)

    // Nor is a block left selected by a pick from one of its dropdowns, or
    // a number typed into it: Blockly hands the focus back to the block
    // when the dropdown (or the box typed into) closes, which selects it.
    const editorShown = () => Blockly.DropDownDiv.isVisible() || Blockly.WidgetDiv.isVisible()
    /** Whether one was open at the last press or key, the one that may close it. */
    let editorWasOpen = false
    const noteEditor = () => {
        editorWasOpen = isOn() && editorShown()
    }
    document.addEventListener('pointerdown', noteEditor, true)
    document.addEventListener('keydown', noteEditor, true)
    const deselectAfterEdit = (event) => {
        if (event.type !== Blockly.Events.SELECTED || !event.newElementId) return
        if (!editorWasOpen || SelectBar) return
        requestAnimationFrame(() => {
            // (not under a ring, which keeps its block selected while open)
            if (SelectBar || editorShown() || document.querySelector('.radial-menu')) return
            editorWasOpen = false
            leaveUnselected()
        })
    }
    workspace.addChangeListener(deselectAfterEdit)

    // ---- the buttons on the canvas: Add Block, top left; View, bottom right ----

    /**
     * A button on the canvas that opens a ring from itself; pressed again
     * while it is open, it closes it.
     */
    const canvasButton = (className, html, label, open, side, Parent = Canvas) => {
        const Button = el('button', `canvas-ring-button ${className}`, html)
        Button.type = 'button'
        Button.setAttribute('aria-label', label)
        Button.addEventListener('click', () => {
            if (Button.closedMenu) {
                Button.closedMenu = false
                return
            }
            // the ring opens beside the button (below or above it), so
            // the button stays clear to press again
            const box = Button.getBoundingClientRect()
            anchor = {
                x: box.left + box.width / 2,
                y: side === 'below' ? box.bottom + 160 : box.top - 160,
            }
            openedBy = Button
            open()
        })
        Parent.append(Button)
        return Button
    }
    // (Devices is the editor's own button, bottom left, as without the menu)

    // The categories in a column down the left, like the toolbox's tabs
    // without its block list: one opens the block wheel on itself.
    const Column = el('nav', 'canvas-categories')
    Column.setAttribute('aria-label', 'Block categories')
    Canvas.append(Column)
    const columnButton = (name, colour, picture, act) => {
        const Button = el('button', 'canvas-category')
        Button.type = 'button'
        Button.dataset.tab = name
        Button.style.setProperty('--colour', colour)
        Button.append(picture, el('span'))
        Button.lastChild.textContent = name
        Button.addEventListener('click', () => {
            // a press on the category the wheel is on closes it
            if (Button.closedMenu) {
                Button.closedMenu = false
                return
            }
            // a greyed button has nothing to show
            if (Button.classList.contains('is-off')) {
                return
            }
            // the end of a swipe is no click
            if (swiped) {
                swiped = false
                return
            }
            act()
        })
        Column.append(Button)
        return Button
    }
    // ---- the block grid: a category's blocks, right of the column ----

    /** Switches the open grid to a tab, or null when no grid is open. */
    let showGridTab = null
    const gridOpen = () => Boolean(Menu?.classList.contains('block-grid'))

    /**
     * Opens a panel right of the categories with one tab's blocks in a
     * grid, as big as fits to read. A click on a block puts it (`pick`),
     * a drag takes it out like from the toolbox; the column switches the
     * tab, and its open category again closes the panel.
     * @param {object[]} tabs As for the wheel.
     * @param {(block: object) => void} pick
     * @param {string} [start] The tab to open on.
     */
    const blockGrid = (tabs, pick, start, forSlot = false) => {
        close({ keep: true })
        stopSelecting()
        greyColumn(tabs, forSlot)
        const box = Canvas.getBoundingClientRect()
        const column = Column.getBoundingClientRect()
        Menu = el('div', 'block-grid')
        Menu.setAttribute('role', 'dialog')
        Menu.style.left = `${column.right - box.left + 12}px`
        const Panel = el('div', 'block-grid__panel')
        const Head = el('div', 'block-grid__head')
        const Body = el('div', 'block-grid__body')
        Panel.append(Head, Body)
        Menu.append(Panel)
        Canvas.append(Menu)
        const Grid = Menu

        /** The tab shown, for the arrows. */
        let current = null
        /**
         * A change of category moves: the panel grows or shrinks from its
         * size to the new one, and the new blocks slide in from the side
         * of the column it came from (up the column, from above). A change
         * while one is moving starts from where that one had got to.
         */
        const SWITCH_MS = 200
        /** 1 for a category lower in the column than `from`, -1 for higher. */
        const wayFrom = (from, to) => {
            const order = (name) => [...Column.children].findIndex((Button) => Button.dataset.tab === name)
            return Math.sign(order(to) - order(from)) || 1
        }
        const animateSwitch = (was, way) => {
            const now = Panel.getBoundingClientRect()
            const ease = 'cubic-bezier(0.2, 0.8, 0.3, 1)'
            if (Math.abs(now.width - was.width) > 1 || Math.abs(now.height - was.height) > 1) {
                Panel.classList.add('is-resizing')
                const resize = Panel.animate(
                    [
                        { width: `${was.width}px`, height: `${was.height}px` },
                        { width: `${now.width}px`, height: `${now.height}px` },
                    ],
                    { duration: SWITCH_MS, easing: ease },
                )
                // (a cancelled one says so late, after the next has begun)
                const done = () => {
                    if (!Panel.getAnimations().length) Panel.classList.remove('is-resizing')
                }
                resize.onfinish = done
                resize.oncancel = done
            }
            Body.animate(
                [
                    { opacity: 0, transform: `translateY(${way * 18}px)` },
                    { opacity: 1, transform: 'none' },
                ],
                { duration: SWITCH_MS, easing: ease },
            )
        }
        const show = (name) => {
            const from = current
            // (the size it is now, mid-change or not, to grow from)
            const was = from ? Panel.getBoundingClientRect() : null
            for (const running of [...Panel.getAnimations(), ...Body.getAnimations()]) running.cancel()
            fill(name)
            if (was && from !== name) {
                Grid.classList.add('is-switching')
                animateSwitch(was, wayFrom(from, name))
            }
        }
        const fill = (name) => {
            current = name
            const tab = tabs.find((each) => each.name === name)
            const look = categories().find((each) => each.name === name)
            const colour = tab?.colour ?? look?.colour ?? RING_COLOUR
            Grid.style.setProperty('--colour', colour)
            // the top bar's bubbles in its top left corner (and a few in the
            // bottom right), in shades of its colour
            if (/^#[0-9a-f]{6}$/i.test(colour)) {
                const corners = cornerMosaicsIn(colour)
                Grid.style.setProperty('--corner-mosaic', corners.topLeft)
                Grid.style.setProperty('--corner-mosaic-low', corners.bottomRight)
            }
            for (const Button of Column.children) {
                Button.classList.toggle('is-open', Button.dataset.tab === name)
            }
            Head.replaceChildren()
            const image = categoryLooks[name]?.icon
            if (image) {
                const Image = el('img')
                Image.src = image
                Image.alt = ''
                Head.append(Image)
            } else {
                Head.append(el('span', 'canvas-category__glyph', lucide(tab?.icon ?? 'clipboard', 18)))
            }
            Head.append(el('b'))
            Head.lastChild.textContent = name
            // (no close button: a click off the panel, Escape or its
            // category again closes it)
            Grid.setAttribute('aria-label', name)

            Body.replaceChildren()
            if (!tab) {
                Body.append(el('p', 'block-grid__empty'))
                Body.lastChild.textContent =
                    name === 'Clipboard'
                        ? 'The clipboard is empty. Put a block on it from its ring: Copy, then Clipboard.'
                        : 'None of these blocks fit there.'
                return
            }
            lastTab = name
            tab.items.forEach((item, index) => {
                const Tile = el('button', 'block-grid__tile')
                Tile.type = 'button'
                Tile.style.setProperty('--delay', `${index * 20}ms`)
                // the Note page: a note, dragged out (a click puts it mid-canvas)
                if (item.note) {
                    Tile.classList.add('block-grid__tile--note')
                    Tile.setAttribute('aria-label', 'Note')
                    Tile.title = 'Drag a note out'
                    const Card = el('span', 'note-tile')
                    Card.append(el('span', 'note-tile__bar'), el('span', 'note-tile__text'))
                    Card.lastChild.textContent = 'Write a note, then drag its link to a block'
                    Tile.append(Card)
                    Tile.addEventListener('click', () => {
                        if (Tile.draggedOut) {
                            Tile.draggedOut = false
                            return
                        }
                        close()
                        editNote(addNote(workspace))
                    })
                    Tile.addEventListener('pointerdown', (event) => dragNoteOut(event, Tile))
                    Body.append(Tile)
                    return
                }
                Tile.setAttribute('aria-label', nameOf(item.block))
                Tile.title = nameOf(item.block)
                Tile.append(picture(item.block))
                // past the caps: greyed, as in the toolbox's block list
                Tile.classList.toggle('is-full', !fitsCaps(item.block))
                // a clipboard stack: an x takes it off the clipboard
                if (item.kept) {
                    const Remove = el('span', 'block-grid__remove', lucide('x', 14))
                    Remove.setAttribute('role', 'button')
                    Remove.setAttribute('aria-label', 'Take off the clipboard')
                    Remove.title = 'Take off the clipboard'
                    // (not a press on the tile: no drag out, no pick)
                    Remove.addEventListener('pointerdown', (event) => event.stopPropagation())
                    Remove.addEventListener('click', (event) => {
                        event.stopPropagation()
                        if (!removeFromClipboard(workspace, item.kept)) return
                        tab.items.splice(tab.items.indexOf(item), 1)
                        Tile.classList.add('is-leaving')
                        setTimeout(() => {
                            Tile.remove()
                            if (!tab.items.length) {
                                Body.append(el('p', 'block-grid__empty'))
                                Body.lastChild.textContent =
                                    'The clipboard is empty. Put a block on it from its ring: Copy, then Clipboard.'
                            }
                        }, 160)
                    })
                    Tile.append(Remove)
                }
                Tile.addEventListener('click', () => pick(item.block))
                Tile.addEventListener('pointerdown', (event) =>
                    dragOut(event, Tile.querySelector('svg'), item.block),
                )
                Body.append(Tile)
                // every block at the same size, its tile just round it
                fitPicture(Tile.querySelector('svg'), 480, 110, 0.68)
            })
        }
        /** The tab `way` from `from`, round the ends (null with one): the arrow keys. */
        const neighbour = (from, way) => {
            const at = tabs.findIndex((each) => each.name === from)
            if (at >= 0 && tabs.length < 2) return null
            const next = at < 0 ? (way > 0 ? 0 : tabs.length - 1) : (at + way + tabs.length) % tabs.length
            return tabs[next] ?? null
        }
        const step = (from, way) => {
            const to = neighbour(from, way)
            if (to) show(to.name)
        }
        showGridTab = show
        turnPage = (way) => step(current, way)
        show(start ?? tabs[0]?.name)
    }

    /**
     * A note taken out of the panel by a press that moves: made under the
     * pointer, held by its top bar, and dragged by Blockly to where it is
     * let go. A press that does not move stays a click.
     */
    const dragNoteOut = (down, Source) => {
        if (down.button !== 0) return
        down.preventDefault()
        Source.draggedOut = false
        const onMove = (move) => {
            if (Math.hypot(move.clientX - down.clientX, move.clientY - down.clientY) < 6) return
            stop()
            if (scrollsList(down, move, Source)) return
            close()
            Source.draggedOut = true
            const note = addNote(workspace)
            const at = Blockly.utils.svgMath.screenToWsCoordinates(
                workspace,
                new Blockly.utils.Coordinate(move.clientX, move.clientY),
            )
            note.moveTo(new Blockly.utils.Coordinate(at.x - 40, at.y - 10))
            const bar = note.getSvgRoot().querySelector('.blocklyCommentTopbarBackground')
            // a press on it, where the pointer is, starts Blockly's own drag
            bar?.dispatchEvent(
                new PointerEvent('pointerdown', {
                    bubbles: true,
                    cancelable: true,
                    composed: true,
                    clientX: move.clientX,
                    clientY: move.clientY,
                    button: 0,
                    buttons: 1,
                    pointerId: move.pointerId,
                    pointerType: move.pointerType,
                    isPrimary: true,
                }),
            )
        }
        const stop = () => {
            document.removeEventListener('pointermove', onMove, true)
            document.removeEventListener('pointerup', stop, true)
        }
        document.addEventListener('pointermove', onMove, true)
        document.addEventListener('pointerup', stop, true)
    }

    /** The Note page, after the categories: one note to drag out. */
    const noteTab = () => ({ name: 'Note', colour: NOTE_COLOUR, icon: 'note', items: [{ note: true }] })

    /** Opens the grid on a tab (a category, the clipboard, or Note). */
    const openGrid = (name, Button) => {
        if (gridOpen()) {
            // the open category again closes it; another switches to it
            if (Button.classList.contains('is-open')) {
                close()
            } else {
                showGridTab?.(name)
            }
            return
        }
        blockGrid([...tabsFor(null), noteTab()], (block) => {
            close()
            placeMiddle(block)
        }, name)
        openedBy = Button
    }
    const fillColumn = () => {
        Column.replaceChildren()
        for (const category of categories()) {
            const icon = categoryLooks[category.name]?.icon
            const Image = el('img')
            Image.src = icon ?? ''
            Image.alt = ''
            const Button = columnButton(category.name, category.colour, Image, () =>
                openGrid(category.name, Button),
            )
        }
        Column.append(el('hr'))
        const Clip = columnButton('Clipboard', CLIPBOARD_COLOUR, el('span', 'canvas-category__glyph', lucide('clipboard', 16)), () =>
            openGrid('Clipboard', Clip),
        )
        // Note opens a page with a note to drag out, like a category
        const NoteButton = columnButton('Note', NOTE_COLOUR, el('span', 'canvas-category__glyph', lucide('note', 16)), () =>
            openGrid('Note', NoteButton),
        )
    }
    // (the block list is there once the toolbox has drawn it)
    requestAnimationFrame(() => {
        fillColumn()
        greyColumn()
        fitColumn()
        glowColumn()
    })

    /**
     * The glow round the column's inside edge (styles.css): beside its
     * first three buttons and its last, each one's colour, and none
     * between.
     */
    const glowColumn = () => {
        const height = Column.scrollHeight
        const first = [...Column.children].filter((Button) => Button.dataset.tab).slice(0, 3)
        if (!height || !first.length) return
        const at = (y) => `${((y / height) * 100).toFixed(1)}%`
        const stops = first.map(
            (Button) => `${Button.style.getPropertyValue('--colour')} ${at(Button.offsetTop + Button.offsetHeight / 2)}`,
        )
        // gone by the bottom of the third
        const third = first[first.length - 1]
        stops.push(`transparent ${at(third.offsetTop + third.offsetHeight)}`)
        // and back by the last (Note), to the bottom
        const last = [...Column.children].filter((Button) => Button.dataset.tab).at(-1)
        if (last && !first.includes(last)) {
            const colour = last.style.getPropertyValue('--colour')
            stops.push(`transparent ${at(last.offsetTop)}`, `${colour} ${at(last.offsetTop + last.offsetHeight / 2)}`)
        }
        Column.style.setProperty('--edge-colours', `linear-gradient(180deg, ${stops.join(', ')})`)
    }

    /** Zooms the column out just enough that all of it fits the canvas. */
    const fitColumn = () => {
        Column.style.zoom = ''
        const room = Canvas.getBoundingClientRect().height - 126
        const needs = Column.scrollHeight
        if (room > 0 && needs > room) {
            Column.style.zoom = String(Math.max(0.55, room / needs))
        }
    }
    window.addEventListener('resize', fitColumn)

    /**
     * Greys the column's buttons that would show nothing: with the panel
     * open, every category not in it (all of them but those with a block
     * that fits, for a slot, and Note then too); otherwise an empty
     * clipboard. A greyed one does nothing when pressed or swiped over.
     */
    // (var: close(), above, calls it, and can run before this line has)
    var greyColumn = (tabs = null, forSlot = false) => {
        const emptyClipboard = !tabs && clipboardStacks(workspace).length === 0
        for (const Button of Column.children) {
            const name = Button.dataset.tab
            if (!name) continue
            const off = tabs
                ? name === 'Note'
                    ? forSlot
                    : !tabs.some((tab) => tab.name === name)
                : name === 'Clipboard' && emptyClipboard
            Button.classList.toggle('is-off', off)
            Button.setAttribute('aria-disabled', String(off))
        }
    }

    // A swipe down or up the column shows each category the pointer
    // passes over in the panel (opening it if it is shut); letting go
    // leaves the last one open.
    let swipe = null
    let swiped = false
    const columnTabAt = (event) => {
        const Button = document
            .elementFromPoint(event.clientX, event.clientY)
            ?.closest?.('.canvas-category')
        return Button &&
            Column.contains(Button) &&
            !Button.classList.contains('is-off')
            ? Button
            : null
    }
    const swipeTo = (Button) => {
        const name = Button.dataset.tab
        if (!gridOpen()) {
            openGrid(name, Button)
        } else if (!Button.classList.contains('is-open')) {
            showGridTab?.(name)
        }
    }
    const onSwipeDown = (event) => {
        if (event.button !== 0) return
        // (no dragging the icon picture off, which would end the swipe)
        event.preventDefault()
        swiped = false
        swipe = { from: columnTabAt(event), y: event.clientY, id: event.pointerId }
    }
    const onSwipeMove = (event) => {
        if (!swipe || event.pointerId !== swipe.id) return
        if (!swiped) {
            if (Math.abs(event.clientY - swipe.y) < 8) return
            swiped = true
            Column.setPointerCapture?.(event.pointerId)
            if (swipe.from) swipeTo(swipe.from)
        }
        const Button = columnTabAt(event)
        if (Button) swipeTo(Button)
    }
    const onSwipeUp = (event) => {
        if (!swipe || event.pointerId !== swipe.id) return
        swipe = null
        Column.releasePointerCapture?.(event.pointerId)
        // (a swipe's own click, if the browser sends one, is skipped above;
        // with none coming, the next real click is not)
        if (swiped) setTimeout(() => (swiped = false), 0)
    }
    Column.addEventListener('pointerdown', onSwipeDown)
    Column.addEventListener('pointermove', onSwipeMove)
    Column.addEventListener('pointerup', onSwipeUp)
    Column.addEventListener('pointercancel', onSwipeUp)
    const ViewButton = canvasButton(
        'canvas-view-button',
        lucide('view', 26),
        'View',
        () => ring(viewItems(), { icon: 'x', label: 'Close', act: close }),
        'above',
    )
    // Tidy Up (in View) lines the stacks up from the canvas's corner, which
    // is under the categories: the view then moves so they start right of
    // them
    var tidyUp = () => {
        workspace.cleanUp()
        const canvas = Canvas.getBoundingClientRect()
        const top = canvas.top + 4
        const scale = workspace.scale
        const first = workspace.getTopBlocks(true)[0]
        if (!first) return
        const at = first.getRelativeToSurfaceXY()
        // where the first stack should sit, in the canvas element's pixels
        const column = Column.getBoundingClientRect()
        const want = { x: (column.width ? column.right - canvas.left : 0) + 24, y: top - canvas.top + 20 }
        workspace.scroll(want.x - at.x * scale, want.y - at.y * scale)
    }

    // a click (Blockly's: a press that did not drag)
    const onClick = (event) => {
        if (!isOn() || SelectBar || event.type !== Blockly.Events.CLICK) {
            return
        }
        // a click on or by the placeholder: Add Block there is open already
        const onOther = event.targetType === 'block' && event.blockId !== Ghost?.id
        if (!onOther && nearGhost(press)) return
        anchor = press
        // on the empty canvas, only a click just over or under a block
        // opens a ring (its other tools are buttons)
        if (event.targetType === 'workspace') {
            // inside a C-shape's mouth first; then an empty socket (its gap
            // is canvas, not block); then over or under a block
            const near = slotAt(press)
            const socket =
                near?.side === 'inside'
                    ? null
                    : workspace
                          .getAllBlocks(false)
                          .filter((block) => !block.isShadow())
                          .map((block) => socketAt(block, press))
                          .find(Boolean)
            // (anywhere else on the empty canvas a hold adds a block, not a
            // click: see holdToAdd)
            const slot = socket ?? near
            if (slot) slotMenu(slot)
        } else if (event.targetType === 'block') {
            let block = workspace.getBlockById(event.blockId)
            // on a number's round socket but not its number: the number's
            // editor all the same (on a touch screen its pad has Add Block)
            const socketOf = block?.isShadow() ? block.outputConnection?.targetConnection : null
            const numberField = socketOf
                ? block.inputList.flatMap((input) => input.fieldRow).find((field) => field.isClickable?.())
                : null
            if (numberField) {
                numberField.showEditor()
                if (!usesNumberPad() && Blockly.WidgetDiv.isVisible()) {
                    showFieldAdd({ field: numberField.getSvgRoot(), connection: socketOf })
                }
                return
            }
            while (block?.isShadow()) {
                block = block.getParent()
            }
            if (block) {
                // on or just by an empty socket: fill it from the panel
                const socket = socketAt(block, press)
                if (socket) {
                    slotMenu(socket)
                    return
                }
                pulse(block)
                blockMenu(block)
            }
        }
    }
    workspace.addChangeListener(onClick)

    // A press held still on the empty canvas: a ring fills round the
    // pointer, and when it is full the Add Block placeholder appears there
    // and the block panel opens. Moving (a drag of the canvas) or letting
    // go first stops it. Over or under a block, in a mouth or a socket, a
    // click does that already, so a hold there does nothing more.
    const HOLD_MS = 385
    /** How long a press is held before the ring shows at all. */
    const HOLD_WAIT_MS = 350
    let hold = null
    const dropHold = () => {
        if (!hold) return
        clearTimeout(hold.timer)
        clearTimeout(hold.showTimer)
        hold.Ring.remove()
        document.removeEventListener('pointermove', hold.onMove, true)
        document.removeEventListener('pointerup', dropHold, true)
        document.removeEventListener('pointercancel', dropHold, true)
        document.removeEventListener('wheel', dropHold, true)
        hold = null
    }
    // the canvas moving under the press (a pan, a scroll, a zoom) ends it
    const onViewport = (event) => {
        if (hold && event.type === Blockly.Events.VIEWPORT_CHANGE) dropHold()
    }
    workspace.addChangeListener(onViewport)
    const holdToAdd = (down) => {
        if (!isOn() || SelectBar || down.button !== 0) return
        // the empty canvas only (its background), not a block or a note
        if (!down.target.closest?.('.blocklyMainBackground')) return
        const point = { x: down.clientX, y: down.clientY }
        if (slotAt(point)) return
        dropHold()
        const { x, y } = local(point)
        const Ring = el('div', 'hold-ring')
        Ring.innerHTML =
            '<svg viewBox="0 0 100 100" aria-hidden="true"><circle class="hold-ring__track" cx="50" cy="50" r="44"/>' +
            '<circle class="hold-ring__fill" cx="50" cy="50" r="44"/></svg>'
        Ring.style.left = `${x}px`
        Ring.style.top = `${y}px`
        Ring.style.setProperty('--hold-ms', `${HOLD_MS}ms`)
        // the ring only shows once the press has been held a moment
        const showTimer = setTimeout(() => Canvas.append(Ring), HOLD_WAIT_MS)
        const onMove = (move) => {
            if (Math.hypot(move.clientX - point.x, move.clientY - point.y) > 4) dropHold()
        }
        const timer = setTimeout(() => {
            dropHold()
            press = point
            anchor = point
            const at = Blockly.utils.svgMath.screenToWsCoordinates(
                workspace,
                new Blockly.utils.Coordinate(point.x, point.y),
            )
            // the placeholder's top left at the press, a little up and left
            slotMenu({ side: 'free', at: { x: at.x - 12, y: at.y - 12 } })
        }, HOLD_WAIT_MS + HOLD_MS)
        hold = { timer, showTimer, Ring, onMove }
        document.addEventListener('pointermove', onMove, true)
        document.addEventListener('pointerup', dropHold, true)
        document.addEventListener('pointercancel', dropHold, true)
        document.addEventListener('wheel', dropHold, true)
    }
    Canvas.addEventListener('pointerdown', holdToAdd, true)

    // A press held still on a block, anywhere on it (its fields too: a
    // small block can be all dropdown, where a tap opens the dropdown),
    // opens the block's ring. Blockly's own handling of the press is
    // called off, so letting go opens nothing more; moving first drags.
    const BLOCK_HOLD_MS = 315
    let blockHold = null
    const dropBlockHold = () => {
        if (!blockHold) return
        clearTimeout(blockHold.timer)
        document.removeEventListener('pointermove', blockHold.onMove, true)
        document.removeEventListener('pointerup', dropBlockHold, true)
        document.removeEventListener('pointercancel', dropBlockHold, true)
        blockHold = null
    }
    const holdOnBlock = (down) => {
        if (!isOn() || SelectBar || down.button !== 0) return
        const node = down.target.closest?.('.blocklyBlockCanvas [data-id]')
        if (!node || down.target.closest('.blocklyWarningIcon')) return
        let block = workspace.getBlockById(node.dataset.id)
        while (block?.isShadow()) block = block.getParent()
        if (!block || block === Ghost) return
        dropBlockHold()
        const point = { x: down.clientX, y: down.clientY }
        const onMove = (move) => {
            if (Math.hypot(move.clientX - point.x, move.clientY - point.y) > 6) dropBlockHold()
        }
        const timer = setTimeout(() => {
            dropBlockHold()
            if (block.isDisposed() || workspace.isDragging()) return
            workspace.cancelCurrentGesture()
            Blockly.WidgetDiv.hide()
            Blockly.DropDownDiv.hideWithoutAnimation()
            press = point
            anchor = point
            pulse(block)
            blockMenu(block)
        }, BLOCK_HOLD_MS)
        blockHold = { timer, onMove }
        document.addEventListener('pointermove', onMove, true)
        document.addEventListener('pointerup', dropBlockHold, true)
        document.addEventListener('pointercancel', dropBlockHold, true)
    }
    Canvas.addEventListener('pointerdown', holdOnBlock, true)

    // the wheel is laid out for the canvas's size
    const onResize = () => {
        if (Menu) {
            close()
        }
    }
    window.addEventListener('resize', onResize)

    return () => {
        close()
        stopSelecting()
        watchBody.disconnect()
        if (toolboxShow) {
            delete toolbox.setVisible
        }
        if (flyoutShow) {
            delete flyout.setVisible
        }
        workspace.removeChangeListener(onClick)
        workspace.removeChangeListener(onCreate)
        workspace.removeChangeListener(sweepPlaceholders)
        window.removeEventListener('pagehide', dropGhost)
        document.removeEventListener('pointerdown', onPress, true)
        Canvas.removeEventListener('pointerdown', holdToAdd, true)
        Canvas.removeEventListener('pointerdown', holdOnBlock, true)
        dropBlockHold()
        workspace.removeChangeListener(onViewport)
        dropHold()
        document.removeEventListener('pointerdown', onNoteDown, true)
        document.removeEventListener('pointerdown', onFieldDown, true)
        document.removeEventListener('pointerdown', onWarningDown, true)
        document.removeEventListener('pointerdown', notePress, true)
        workspace.removeChangeListener(onOverlapChange)
        workspace.removeChangeListener(deselectAfterDrag)
        workspace.removeChangeListener(deselectAfterEdit)
        document.removeEventListener('pointerdown', noteEditor, true)
        document.removeEventListener('keydown', noteEditor, true)
        clearTimeout(overlapTimer)
        document.removeEventListener('pointermove', onDragMove, true)
        document.removeEventListener('pointerup', onFieldUp, true)
        dropFieldAdd()
        setNumberPadKey(null)
        for (const type of ['pointerdown', 'pointerup', 'mousedown', 'contextmenu']) {
            Canvas.removeEventListener(type, noRightClick, true)
        }
        menuOwners.forEach((owner, index) => (owner.showContextMenu = ownMenus[index]))
        document.removeEventListener('pointerup', onNoteUp, true)
        Column.remove()
        window.removeEventListener('resize', fitColumn)
        ViewButton.remove()
        document.removeEventListener('keydown', onKey)
        document.removeEventListener('pointermove', onSlide, true)
        document.removeEventListener('pointerup', onLetGo, true)
        clearTimeout(dwellTimer)
        window.removeEventListener('resize', onResize)
    }
}
