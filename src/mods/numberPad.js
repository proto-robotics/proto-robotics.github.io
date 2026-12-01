/*
 * The number pad: what a tap on a number on a block opens, on every device,
 * in place of Blockly's editors (a text box over the number on a computer,
 * and on a phone or iPad `window.prompt("Change value:")`, which said
 * neither what it changed nor what was allowed, opened the letter keyboard,
 * and took 600000 seconds without a word).
 *
 * It opens under the number (Blockly's drop-down layer, which keeps it on
 * screen and flips it above when there is no room below), titled with what
 * the number is and its range ("Power", "0 to 100"), from the slot's range
 * in its library (kit.js, `num`). Keys 0 to 9, a point only where the range
 * takes decimals, a minus only where it goes below 0, Delete, - and +
 * steppers, and Done. Done rounds to the range's step and clamps into it,
 * and a toast says when it clamped ("Power goes up to 100, so it is 100").
 * A tap outside keeps what was typed, as Blockly's own text box did;
 * Escape leaves the number as it was. A keyboard works too: digits, point,
 * minus, Backspace, Enter, Escape, and the up and down arrows to step.
 * No text field is focused, so a touch screen shows no keyboard.
 *
 * Installed by injectMods (mods.js) for every FieldNumber, so the hidden
 * number blocks in slots and a library's own number fields all use it. The
 * key logic is helpers/numberEntry.js.
 */

import * as Blockly from 'blockly'
import { button, div, on, span } from 'ellipsi'

import { slotRange } from '../libraries/engine'
import {
    finishEntry,
    formatNumber,
    fullRange,
    keysFor,
    pressKey,
    rangeText,
    startEntry,
} from '../helpers/numberEntry'
import { showToast } from '../helpers/toastHelper'

/**
 * What a number field may hold. A number in a block's slot (the hidden
 * number block, or a number block dropped there) takes the slot's range; a
 * field with its own bounds (kit.js `fields.number`) takes those.
 * @param {Blockly.FieldNumber} field
 * @returns {ReturnType<typeof fullRange>} A full range (numberEntry.js).
 */
export const rangeOfField = (field) => {
    const block = field.getSourceBlock?.()
    const parent = block?.outputConnection?.targetBlock?.() ?? null
    if (parent) {
        const input = parent.getInputWithBlock?.(block)
        const range = input ? slotRange(parent, input.name) : null
        if (range) {
            return fullRange(range)
        }
    }
    const min = field.getMin?.()
    const max = field.getMax?.()
    const precision = field.getPrecision?.()
    return fullRange({ min, max, step: precision })
}

/** The pad that is open, if any: closing it from outside goes through here. */
let current = null

/**
 * Opens the pad for a number field, under it.
 * @param {Blockly.FieldNumber} field
 * @returns {{press: (key: string) => void, done: () => void, cancel: () => void, element: HTMLElement}}
 *     Its controls, for the tests.
 */
export const openNumberPad = (field) => {
    // one pad at a time: the one open keeps what was typed in it
    current?.done()

    const range = rangeOfField(field)
    const before = Number(field.getValue())
    const keys = keysFor(range)
    let entry = startEntry(before)
    let finished = false

    const Display = div({
        class: 'number-pad-display',
        role: 'status',
        'aria-live': 'polite',
    })
    const render = () => {
        Display.textContent = entry.text || ' '
        Display.classList.toggle('fresh', entry.fresh)
    }

    const press = (key) => {
        if (finished) {
            return
        }
        entry = pressKey(entry, key, range, before)
        render()
    }

    /** Puts the number in the field; once, however the pad closes. */
    const commit = () => {
        if (finished) {
            return
        }
        finished = true
        const block = field.getSourceBlock?.()
        if (!block || block.isDeadOrDying?.()) {
            return
        }
        const { value, message } = finishEntry(entry, range, before)
        if (value !== before) {
            field.setValue(value)
        }
        if (message) {
            showToast('info', message, undefined, { key: 'number-pad' })
        }
    }

    const key = (label, value, more = {}) =>
        button(
            {
                type: 'button',
                class: `number-pad-key ${more.class ?? ''}`.trim(),
                ...(more.aria ? { 'aria-label': more.aria } : {}),
            },
            label,
            on('click', () => press(value)),
        )
    // an empty place on the grid where a key the range has no use for
    // would be (a point for whole numbers, a minus for numbers above 0)
    const gap = () => span({ class: 'number-pad-gap', 'aria-hidden': 'true' })

    const nudge = formatNumber(range.nudge)
    const Pad = div(
        {
            class: 'number-pad',
            role: 'dialog',
            'aria-label': `${range.title}, ${rangeText(range)}`,
        },
        div(
            { class: 'number-pad-head' },
            span({ class: 'number-pad-title' }, range.title),
            span({ class: 'number-pad-range' }, rangeText(range)),
        ),
        div(
            { class: 'number-pad-row' },
            key(`−${nudge}`, 'less', {
                class: 'number-pad-step',
                aria: `${nudge} less`,
            }),
            Display,
            key(`+${nudge}`, 'more', {
                class: 'number-pad-step',
                aria: `${nudge} more`,
            }),
        ),
        div(
            { class: 'number-pad-keys' },
            key('7', '7'),
            key('8', '8'),
            key('9', '9'),
            key('Delete', 'delete', { class: 'number-pad-delete' }),
            key('4', '4'),
            key('5', '5'),
            key('6', '6'),
            button(
                { type: 'button', class: 'number-pad-key number-pad-done' },
                'Done',
                on('click', () => done()),
            ),
            key('1', '1'),
            key('2', '2'),
            key('3', '3'),
            keys.minus
                ? key('−', '-', { class: 'number-pad-sign', aria: 'Minus' })
                : gap(),
            key('0', '0'),
            keys.point ? key('.', '.', { aria: 'Point' }) : gap(),
        ),
    )
    render()

    /** The keyboard, while the pad is open. */
    const onKeyDown = (event) => {
        const typed =
            {
                Backspace: 'delete',
                Delete: 'delete',
                ArrowUp: 'more',
                ArrowDown: 'less',
                ',': '.',
            }[event.key] ?? event.key
        if (event.key === 'Enter') {
            done()
        } else if (event.key === 'Escape') {
            cancel()
        } else if (/^([0-9.\-]|delete|more|less)$/.test(typed)) {
            press(typed)
        } else {
            return
        }
        event.preventDefault()
        event.stopPropagation()
    }

    // clearing the layer makes it anew, so its content element is only
    // fetched after that
    Blockly.DropDownDiv.hideWithoutAnimation()
    Blockly.DropDownDiv.clearContent()
    const Content = Blockly.DropDownDiv.getContentDiv()
    // the new layer is not yet marked as the editor's, which the library
    // build's scoped stylesheet needs (blocklyHelper.js, setWidgetHost)
    Content.parentElement?.classList.add('proto-ide-widgets')
    /** Runs however the pad closes: Done, Escape, a tap outside. */
    const onHide = () => {
        commit()
        document.removeEventListener('keydown', onKeyDown, true)
        // Blockly's drop-down layer is shared with the dropdown fields
        Content.style.removeProperty('max-height')
        Content.classList.remove('number-pad-content')
        if (current === controls) {
            current = null
        }
    }

    const done = () => {
        commit()
        Blockly.DropDownDiv.hideIfOwner(field, true)
        onHide()
    }
    const cancel = () => {
        finished = true
        Blockly.DropDownDiv.hideIfOwner(field, true)
        onHide()
    }

    Content.append(Pad)
    // the layer is at most 300px tall for a list; the pad is taller
    Content.style.maxHeight = 'none'
    Content.classList.add('number-pad-content')
    Blockly.DropDownDiv.setColour('#ffffff', '#cfd3da')
    Blockly.DropDownDiv.showPositionedByField(field, onHide)
    document.addEventListener('keydown', onKeyDown, true)

    const controls = { press, done, cancel, element: Pad }
    current = controls
    return controls
}

/** @returns {object|null} The open pad's controls, as openNumberPad returns them. */
export const openPad = () => current

/**
 * Makes every number field open the pad instead of Blockly's editors.
 * Called once by injectMods.
 */
export const installNumberPad = () => {
    Blockly.FieldNumber.prototype.showEditor_ = function () {
        openNumberPad(this)
    }
}
