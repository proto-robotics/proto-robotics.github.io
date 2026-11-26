/*
 * A number pad for a block's number field on a touch screen, in place of
 * the tablet's own keyboard: the number pads Android and iPad show have
 * no minus key (or not always), and a number on a block can be below 0.
 *
 * When a number field's editor opens on a touch screen, its box asks for
 * no keyboard (inputmode none) and this pad opens under the field: the
 * digits, a point, a minus that turns the number's sign round, a key to
 * rub out, and Done. Each key types into the editor's box as a key on a
 * keyboard would, so Blockly checks and keeps the number as usual. The
 * pad goes when the editor closes.
 *
 * A page can add one key of its own across the top (the simplified menu:
 * Add Block, a block in that slot instead of the number).
 */

/** Whether the screen is mainly touched (a tablet), not a mouse's. */
export const usesNumberPad = () => window.matchMedia?.('(pointer: coarse)').matches ?? false

/**
 * @typedef {object} PadKey
 * @property {string} label For assistive tech.
 * @property {Element} picture What the key shows.
 * @property {() => void} act
 * @property {() => void} [shown] Run once the pad is on the page (to size
 *     the picture to its drawing).
 */

/** @type {null | ((field: object) => PadKey | null)} */
let extraKey = null

/**
 * A key of the page's own across the top of the pad, for a field, or none.
 * @param {null | ((field: object) => PadKey | null)} make
 */
export const setNumberPadKey = (make) => {
    extraKey = make
}

let Pad = null

/** Closes the pad, if open. */
export const closeNumberPad = () => {
    Pad?.remove()
    Pad = null
}

const key = (className, text, act, label = text) => {
    const Key = document.createElement('button')
    Key.type = 'button'
    Key.className = `number-pad__key ${className}`.trim()
    Key.textContent = text
    Key.setAttribute('aria-label', label)
    // (the editor's box keeps the focus, and Blockly does not see the press)
    Key.addEventListener('pointerdown', (event) => {
        event.preventDefault()
        event.stopPropagation()
    })
    Key.addEventListener('click', (event) => {
        event.stopPropagation()
        act()
    })
    return Key
}

/**
 * Opens the pad under a number field's open editor.
 * @param {object} field The Blockly field being edited.
 * @param {HTMLInputElement} input Its editor's box.
 */
export const openNumberPad = (field, input) => {
    closeNumberPad()
    // what a key typed tells Blockly, as typing does
    const changed = () => input.dispatchEvent(new Event('input', { bubbles: true }))
    const type = (text) => {
        input.setRangeText(text, input.selectionStart ?? input.value.length, input.selectionEnd ?? input.value.length, 'end')
        changed()
    }
    const rubOut = () => {
        const start = input.selectionStart ?? input.value.length
        const end = input.selectionEnd ?? input.value.length
        if (start !== end) input.setRangeText('', start, end, 'end')
        else if (start > 0) input.setRangeText('', start - 1, start, 'end')
        changed()
    }
    // the minus turns the number's sign round, wherever the caret is
    const turnSign = () => {
        const value = input.value
        input.value = value.startsWith('-') ? value.slice(1) : `-${value}`
        input.setSelectionRange(input.value.length, input.value.length)
        changed()
    }
    // a point only once
    const point = () => {
        const selected = input.value.slice(input.selectionStart ?? 0, input.selectionEnd ?? 0)
        if (!input.value.includes('.') || selected.includes('.')) type('.')
    }
    // Done is Enter: Blockly keeps the number and closes the editor
    const done = () => input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))

    Pad = document.createElement('div')
    Pad.className = 'number-pad'
    Pad.setAttribute('role', 'group')
    Pad.setAttribute('aria-label', 'Number pad')
    const own = extraKey?.(field)
    if (own) {
        const Own = key('number-pad__own', '', () => {
            closeNumberPad()
            own.act()
        }, own.label)
        Own.append(own.picture)
        Pad.append(Own)
    }
    for (const digit of ['7', '8', '9']) Pad.append(key('', digit, () => type(digit)))
    Pad.append(key('number-pad__rub', '⌫', rubOut, 'Rub out'))
    for (const digit of ['4', '5', '6']) Pad.append(key('', digit, () => type(digit)))
    Pad.append(key('number-pad__sign', '−', turnSign, 'Minus'))
    for (const digit of ['1', '2', '3']) Pad.append(key('', digit, () => type(digit)))
    Pad.append(key('', '.', point, 'Point'))
    Pad.append(key('number-pad__zero', '0', () => type('0')))
    Pad.append(key('number-pad__done', 'Done', done))
    // (no press on it reaches the canvas)
    Pad.addEventListener('pointerdown', (event) => event.stopPropagation())
    document.body.append(Pad)
    own?.shown?.()

    // under the field, or over it when there is no room below; on screen
    const at = input.getBoundingClientRect()
    const pad = Pad.getBoundingClientRect()
    const below = at.bottom + 10 + pad.height < innerHeight - 8
    Pad.style.left = `${Math.min(Math.max(8, at.left + at.width / 2 - pad.width / 2), innerWidth - pad.width - 8)}px`
    Pad.style.top = `${below ? at.bottom + 10 : Math.max(8, at.top - 10 - pad.height)}px`
}
