/*
 * Blockly's own sounds, every time. Blockly clicks when a dragged block
 * joins another and plays its delete sound when a block is deleted with
 * its animation, but nothing when a block is put down by code (the
 * simplified menu's panel and slots, a paste), joined by code, dropped
 * where it joins nothing, or deleted without the animation. This plays
 * the click for a block put down or joined, and the delete sound for one
 * deleted, whenever Blockly has not just played it itself.
 *
 * Undo, redo and loading a program stay quiet, as in Blockly: their
 * events are not recorded for undo.
 */

import * as Blockly from 'blockly'

/** How long after an edit Blockly's own sound would have played, in ms. */
const WAIT = 120

/**
 * @param {Blockly.WorkspaceSvg} workspace
 * @returns {() => void} Stops.
 */
export const startBlockSounds = (workspace) => {
    const audio = workspace.getAudioManager?.()
    if (!audio) return () => {}
    // when each sound last played (Blockly's own plays too)
    const played = {}
    const play = audio.play
    audio.play = function (name, ...rest) {
        played[name] = performance.now()
        return play.call(this, name, ...rest)
    }

    // one sound for an edit, however many events it makes, and none when
    // Blockly played it just before or after (its sound comes before the
    // event for a delete, after it for a join); `unless` names a sound that
    // stands for this one (a drag that ends in a delete has no click)
    const recently = (name, at) => Math.abs((played[name] ?? -Infinity) - at) <= WAIT
    const waiting = {}
    const soon = (name, unless = null) => {
        if (waiting[name]) return
        const at = performance.now()
        waiting[name] = setTimeout(() => {
            waiting[name] = 0
            const now = performance.now()
            if (recently(name, at) || recently(name, now)) return
            if (unless && (recently(unless, at) || recently(unless, now))) return
            audio.play(name)
        }, WAIT)
    }

    // a block made by a drag out of the toolbox or a panel is the drag's:
    // its sound is at the drop
    const dragged = new Set()
    const onChange = (event) => {
        if (workspace.isDragging?.() && event.type !== Blockly.Events.BLOCK_DRAG) return
        if (event.type === Blockly.Events.BLOCK_DRAG) {
            if (event.isStart) {
                dragged.add(event.blockId)
            } else {
                dragged.delete(event.blockId)
                soon('click', 'delete')
            }
            return
        }
        if (!event.recordUndo) return
        if (event.type === Blockly.Events.BLOCK_CREATE) {
            // (wait a moment: a drag out starts just after)
            setTimeout(() => {
                if (!dragged.has(event.blockId) && !workspace.isDragging?.()) soon('click')
            }, 0)
        } else if (event.type === Blockly.Events.BLOCK_MOVE && event.newParentId && !event.reason?.includes('drag')) {
            soon('click')
        } else if (event.type === Blockly.Events.BLOCK_DELETE) {
            soon('delete')
        }
    }
    workspace.addChangeListener(onChange)

    return () => {
        workspace.removeChangeListener(onChange)
        audio.play = play
        for (const timer of Object.values(waiting)) clearTimeout(timer)
    }
}
