/*
 * Bigger places to tap: an invisible rectangle around each number,
 * dropdown and other tappable field of a block, at least a given size,
 * which a tap anywhere in counts as a tap on the field. The lesson chrome
 * asks for 44 by 44 screen pixels at its starting zoom (src/lib.js), the
 * size a child's finger needs; a number slot is drawn 10 to 17 pixels tall.
 * Nothing changes how a block looks.
 *
 * The rectangles are drawn by the renderer (proto_renderer.js) after each
 * block, on top of the block and of the hidden number blocks in its slots,
 * and passed to the field they belong to as Blockly's own field does with
 * its press. Where two fields' rectangles would overlap (a number just
 * before a dropdown), each stops halfway between the two; a real block
 * dropped in a slot keeps all of its own area; and a rectangle never
 * leaves its row of the block, so it cannot cover the blocks inside a loop
 * or the block underneath.
 *
 * Off unless a workspace asks for it (setHitArea), so the full IDE is as it
 * was.
 */

import * as Blockly from 'blockly'

const { Types } = Blockly.blockRendering

/** Each workspace's minimum hit size, in workspace units. */
const sizes = new WeakMap()

/**
 * Gives every tappable field on a workspace's blocks a hit area at least
 * this big.
 * @param {Blockly.WorkspaceSvg} workspace
 * @param {number} units The smallest width and height, in workspace units
 *     (screen pixels divided by the zoom).
 */
export const setHitArea = (workspace, units) => {
    if (units > 0) {
        sizes.set(workspace, units)
    } else {
        sizes.delete(workspace)
    }
}

/** @returns {number} The workspace's hit size, or 0 for none. */
export const hitAreaOf = (workspace) => sizes.get(workspace) ?? 0

/** The rectangles drawn for each block, and their listeners. */
const drawn = new WeakMap()

/** Takes a block's rectangles away. */
const clear = (block) => {
    for (const { rect, bind } of drawn.get(block) ?? []) {
        Blockly.browserEvents.unbind(bind)
        rect.remove()
    }
    drawn.delete(block)
}

/** @returns {Blockly.Field|null} The field a tap on this hidden block edits. */
const fieldOfShadow = (shadow) => {
    for (const input of shadow.inputList) {
        for (const field of input.fieldRow) {
            if (field.isClickable?.() || field.EDITABLE) {
                return field
            }
        }
    }
    return null
}

/**
 * The rows a field's rectangle may reach into: its own, and the thin rows
 * above and below it (the block's top and bottom edges, the gaps between
 * rows), never a row that holds other blocks.
 * @returns {{top: number, bottom: number}}
 */
const rowReach = (rows, index) => {
    const thin = (row) =>
        Types.isSpacer(row) || Types.isTopRow(row) || Types.isBottomRow(row)
    let top = rows[index].yPos
    let bottom = rows[index].yPos + rows[index].height
    for (let i = index - 1; i >= 0 && thin(rows[i]); i--) {
        top = rows[i].yPos
    }
    for (let i = index + 1; i < rows.length && thin(rows[i]); i++) {
        bottom = rows[i].yPos + rows[i].height
    }
    return { top, bottom }
}

/**
 * The places to tap on one row: its fields that can be tapped and the
 * hidden number blocks in its slots, and in the way, the real blocks in its
 * slots.
 */
const rowItems = (row) => {
    const items = []
    for (const elem of row.elements) {
        const top =
            (elem.centerline ?? row.yPos + row.height / 2) - elem.height / 2
        const box = {
            left: elem.xPos,
            right: elem.xPos + elem.width,
            top,
            bottom: top + elem.height,
        }
        if (Types.isField(elem)) {
            if (elem.field.isClickable?.()) {
                items.push({ ...box, field: elem.field })
            }
        } else if (Types.isInlineInput(elem)) {
            const child = elem.input?.connection?.targetBlock?.()
            if (!child) {
                continue
            }
            const field = child.isShadow() ? fieldOfShadow(child) : null
            items.push(field ? { ...box, field } : { ...box, obstacle: true })
        }
    }
    return items.sort((a, b) => a.left - b.left)
}

/**
 * Draws a block's hit areas, after the renderer has drawn the block.
 * @param {Blockly.BlockSvg} block
 * @param {Blockly.blockRendering.RenderInfo} info The renderer's measurements.
 */
export const drawHitAreas = (block, info) => {
    clear(block)
    const size = sizes.get(block.workspace)
    if (
        !size ||
        info.RTL ||
        block.isShadow() ||
        block.isInFlyout ||
        block.isInsertionMarker?.() ||
        !block.isEditable?.()
    ) {
        return
    }
    const root = block.getSvgRoot()
    const made = []
    info.rows.forEach((row, index) => {
        const items = rowItems(row)
        if (!items.some((item) => item.field)) {
            return
        }
        const reach = rowReach(info.rows, index)
        items.forEach((item, i) => {
            if (!item.field) {
                return
            }
            const cx = (item.left + item.right) / 2
            const cy = (item.top + item.bottom) / 2
            const halfWidth = Math.max(item.right - item.left, size) / 2
            const halfHeight = Math.max(item.bottom - item.top, size) / 2
            let left = cx - halfWidth
            let right = cx + halfWidth
            // a neighbouring field: halfway; a real block: its own edge
            const before = items[i - 1]
            const after = items[i + 1]
            if (before) {
                left = Math.max(
                    left,
                    before.obstacle
                        ? before.right
                        : (before.right + item.left) / 2,
                )
            }
            if (after) {
                right = Math.min(
                    right,
                    after.obstacle ? after.left : (item.right + after.left) / 2,
                )
            }
            const top = Math.max(cy - halfHeight, reach.top)
            const bottom = Math.min(cy + halfHeight, reach.bottom)
            if (right <= left || bottom <= top) {
                return
            }
            const rect = Blockly.utils.dom.createSvgElement(
                'rect',
                {
                    class: 'protoHitArea',
                    x: left,
                    y: top,
                    width: right - left,
                    height: bottom - top,
                    fill: 'transparent',
                },
                root,
            )
            // the press goes to the field, as a press on the field itself
            // would; the block's own handler then starts the gesture
            const bind = Blockly.browserEvents.conditionalBind(
                rect,
                'pointerdown',
                item.field,
                item.field.onMouseDown_,
            )
            made.push({ rect, bind })
        })
    })
    if (made.length) {
        drawn.set(block, made)
    }
}

/** The renderer's drawer, with the hit areas after the block. */
export class HitAreaDrawer extends Blockly.blockRendering.Drawer {
    draw() {
        super.draw()
        drawHitAreas(this.block_, this.info_)
    }
}
