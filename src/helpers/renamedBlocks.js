/*
 * Old saved programs, brought up to date as they load (setBlocklyState in
 * blocklyHelper.js): every library's own migration first (its
 * `renames.migrate`), then the block types the libraries renamed. Kept
 * apart from blocklyHelper so tests can use it without a page.
 */

import { blockRenames, deviceRenames, lastBlockTypes, migrations, numberShadowTypes, numberSlots } from '../libraries/engine'
import { mapBlocks } from '../libraries/kit'

/**
 * A block type or device kind a host names (a task's required blocks), as
 * it is called now.
 * @param {string} type
 * @returns {string}
 */
export const currentBlockType = (type) => blockRenames[type] ?? deviceRenames[type] ?? type

/**
 * A saved program with every library's changes since it was saved.
 * @param {object} state A serialized workspace.
 * @returns {object}
 */
export const renameOldBlocks = (state) => {
    const migrated = cutUnderLast(migrations.reduce((current, migrate) => migrate(current), state))
    return mapBlocks(migrated, (blockState) =>
        slotsUpToDate(
            blockRenames[blockState.type] ? { ...blockState, type: blockRenames[blockState.type] } : blockState,
        ),
    )
}

/** How far below its stack a stack cut from under a Forever goes. */
const CUT_DROP = 160

/**
 * Blocks saved under a Forever (before nothing could go there): each run
 * under one becomes a stack of its own, below the stack it was in. They
 * never ran, and still do not (stacks run from the top down), but the
 * program loads: Blockly cannot put a block under one with no connection
 * there.
 */
const cutUnderLast = (state) => {
    if (!state?.blocks?.blocks?.length) return state
    const cut = []
    const visit = (blockState, top) => {
        if (!blockState || typeof blockState !== 'object') return blockState
        const inputs = Object.fromEntries(
            Object.entries(blockState.inputs ?? {}).map(([name, input]) => [
                name,
                { ...input, ...(input?.block ? { block: visit(input.block, top) } : {}) },
            ]),
        )
        let next = blockState.next?.block ? visit(blockState.next.block, top) : null
        if (next && lastBlockTypes.has(blockState.type)) {
            cut.push({ ...next, x: top.x ?? 0, y: (top.y ?? 0) + CUT_DROP * (cut.length + 1) })
            next = null
        }
        const { next: _old, ...rest } = blockState
        return {
            ...rest,
            ...(blockState.inputs ? { inputs } : {}),
            ...(next ? { next: { ...blockState.next, block: next } } : {}),
        }
    }
    const blocks = state.blocks.blocks.map((top) => visit(top, top))
    return cut.length ? { ...state, blocks: { ...state.blocks, blocks: [...blocks, ...cut] } } : state
}

/**
 * Each number slot's number as the slot's own hidden number block type, so
 * it gets the slot's range: a Spin saved before power had one (num_50)
 * now holds it to -100 to 100 (num_50_to_m100_100). Its number stays.
 */
const slotsUpToDate = (blockState) => {
    const slots = numberSlots[blockState.type]
    if (!slots || !blockState.inputs) return blockState
    let inputs = blockState.inputs
    for (const [name, type] of Object.entries(slots)) {
        const shadow = inputs[name]?.shadow
        if (shadow && shadow.type !== type && numberShadowTypes.has(shadow.type)) {
            inputs = { ...inputs, [name]: { ...inputs[name], shadow: { ...shadow, type } } }
        }
    }
    return inputs === blockState.inputs ? blockState : { ...blockState, inputs }
}
