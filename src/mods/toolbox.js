/*
 * The continuous toolbox, with a fold: tapping the category that is already
 * selected hides the flyout, so the workspace gets its width back (on an
 * iPad the flyout takes a third of the screen). Tapping any category opens
 * the flyout again, scrolled to that category. Registered in mods.js.
 */

import * as Blockly from 'blockly'
import { ContinuousToolbox } from '@blockly/continuous-toolbox'

export class ProtoToolbox extends ContinuousToolbox {
    /**
     * A tap on a tab. On the open one, with the flyout showing, it folds;
     * any other tap selects as usual (updateFlyout_ opens a folded flyout).
     * @param {PointerEvent} e The pointer event.
     */
    onClick_(e) {
        const id = e.target?.getAttribute?.('id')
        const item = id ? this.getToolboxItemById(id) : null
        if (item && item === this.getSelectedItem() && this.isFlyoutOpen()) {
            // keeps the focus manager from selecting the tab again
            // (Toolbox.onTreeFocus skips while the pointer is down)
            this.mouseDown = true
            this.fold()
            Blockly.Touch.clearTouchIdentifier()
            return
        }
        super.onClick_(e)
    }

    /**
     * The plugin refreshes its flyout 100ms after it is asked to (a device
     * added, the editor attached); an editor destroyed within that time
     * had the refresh run on its disposed flyout, which threw and left
     * Blockly's events switched off for the next editor on the page.
     */
    dispose() {
        clearTimeout(this.refreshDebouncer)
        super.dispose()
    }

    /** @returns {boolean} Whether the flyout is showing. */
    isFlyoutOpen() {
        return Boolean(this.getFlyout()?.isVisible())
    }

    /** Hides the flyout and leaves no tab selected; the workspace widens. */
    fold() {
        const item = this.getSelectedItem()
        if (item) {
            this.deselectItem_(item)
        }
        this.getFlyout()?.hide()
        this.workspace_.resize()
    }

    /** Opens a folded flyout when a tab is picked, then scrolls to it (the plugin's job). */
    updateFlyout_(oldItem, newItem) {
        const wasOpen = this.isFlyoutOpen()
        super.updateFlyout_(oldItem, newItem)
        if (!wasOpen && this.isFlyoutOpen()) {
            this.workspace_.resize()
        }
    }

    /**
     * Where a dragged block is deleted: the flyout while it shows (the
     * plugin's choice), and the tab column while it is folded.
     */
    getClientRect() {
        const Column = simplifiedColumn(this.workspace_)
        if (Column) {
            // the simplified menu hides the toolbox (radialMenu.js), and
            // Blockly deletes nothing on a hidden one: its category column
            // is where a block goes to be deleted, from its top to its
            // bottom and on past the left edge, as the toolbox was
            const box = Column.getBoundingClientRect()
            return new Blockly.utils.Rect(box.top, box.bottom, -1e7, box.right)
        }
        return this.isFlyoutOpen()
            ? super.getClientRect()
            : Blockly.Toolbox.prototype.getClientRect.call(this)
    }

    /** The column shows that a drop there deletes, as the toolbox does. */
    updateCursorDeleteStyle_(over) {
        super.updateCursorDeleteStyle_(over)
        simplifiedColumn(this.workspace_)?.classList.toggle('is-deleting', over && this.wouldDelete_)
    }
}

/**
 * The simplified menu's category column, while that menu is on for the
 * editor the workspace is in (the page's body has the class, or a library
 * editor's root does): the column on that editor's canvas.
 */
const simplifiedColumn = (workspace) => {
    const On = workspace?.getInjectionDiv?.()?.closest('.simplified')
    if (!On) return null
    const Column = workspace.getInjectionDiv().closest('.block-canvas-wrap')?.querySelector('.canvas-categories') ??
        On.querySelector('.canvas-categories')
    return Column?.getClientRects().length ? Column : null
}
