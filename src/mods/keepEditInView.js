/*
 * Text being typed stays in sight. When the keyboard comes up it covers
 * the bottom of the screen: on Android the page gets shorter, on an iPad
 * the visible part of it does (visualViewport). Whatever is being typed
 * into on the canvas (a note, or a block's text box) is then scrolled up,
 * with the view, to just above the keyboard. Blockly's own answer was to
 * move the block itself into view, which moved a learner's program
 * around each time the keyboard opened.
 */

import * as Blockly from 'blockly'

/** How far from the canvas's edges (and the keyboard) the text is kept, in px. */
const MARGIN = 24

/** How long the keyboard takes to open, after the focus (ms). */
const KEYBOARD_DELAYS = [80, 350, 700]

/**
 * The editor of a field resizes itself on a window resize and no longer
 * moves its block (the view moves instead, below).
 */
const noBumpOnResize = () => {
    // (FieldInput, under the text and number fields, is not exported)
    const FieldInput = Object.getPrototypeOf(Blockly.FieldTextInput.prototype)
    FieldInput.repositionForWindowResize = function () {
        if (!(this.getSourceBlock()?.getRootBlock() instanceof Blockly.BlockSvg)) {
            return false
        }
        this.resizeEditor_()
        return true
    }
}
let patched = false

/**
 * Keeps whatever is typed into on the workspace's canvas above the keyboard.
 * @param {Blockly.WorkspaceSvg} workspace
 * @returns {() => void} Stops.
 */
export const startKeepEditInView = (workspace) => {
    if (!patched) {
        noBumpOnResize()
        patched = true
    }

    /** The note's words or the field's text box being typed into, if any. */
    const editing = () => {
        const Box = document.activeElement
        if (!Box?.matches?.('textarea, input')) return null
        const onCanvas =
            workspace.getParentSvg().contains(Box) ||
            Blockly.WidgetDiv.getDiv()?.contains(Box)
        return onCanvas ? Box : null
    }

    const reveal = () => {
        const Box = editing()
        if (!Box || workspace.isDragging()) return
        const canvas = workspace.getParentSvg().getBoundingClientRect()
        // (the visible part of the page: on an iPad the keyboard covers
        // it without making the page shorter; mid-way through the
        // keyboard opening it can read nearly nothing, which is skipped)
        const view = window.visualViewport
        const seen = view && view.height > 120 ? view : null
        const top = Math.max(canvas.top, seen?.offsetTop ?? 0) + MARGIN
        const bottom =
            Math.min(canvas.bottom, seen ? seen.offsetTop + seen.height : innerHeight) - MARGIN
        if (bottom - top < 40) return
        const left = canvas.left + MARGIN
        const right = canvas.right - MARGIN
        const box = Box.getBoundingClientRect()
        // its bottom (where the typing usually is) above the keyboard,
        // and its top on screen too when there is room for all of it
        let dy = 0
        if (box.bottom > bottom) dy = bottom - box.bottom
        if (box.top + dy < top && box.height <= bottom - top) dy = top - box.top
        let dx = 0
        if (box.right > right) dx = right - box.right
        if (box.left + dx < left) dx = left - box.left
        if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return
        workspace.scroll(workspace.scrollX + dx, workspace.scrollY + dy)
        // (a field's text box sits over the field, apart from the canvas)
        Blockly.WidgetDiv.repositionForWindowResize()
    }

    let frame = 0
    const soon = () => {
        cancelAnimationFrame(frame)
        // (after Blockly has fitted the canvas to the new size)
        frame = requestAnimationFrame(() => {
            frame = requestAnimationFrame(reveal)
        })
    }
    let timers = []
    const onFocus = () => {
        if (!editing()) return
        timers.forEach(clearTimeout)
        timers = KEYBOARD_DELAYS.map((ms) => setTimeout(reveal, ms))
    }

    window.addEventListener('resize', soon)
    window.visualViewport?.addEventListener('resize', soon)
    document.addEventListener('focusin', onFocus)
    return () => {
        cancelAnimationFrame(frame)
        timers.forEach(clearTimeout)
        window.removeEventListener('resize', soon)
        window.visualViewport?.removeEventListener('resize', soon)
        document.removeEventListener('focusin', onFocus)
    }
}
