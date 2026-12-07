/*
 * Our changes to Blockly, registered once before the first workspace is
 * created (injectMods): the block renderer, the always-open toolbox with
 * its flyouts (flyouts.js), the toolbox tabs (categories.js), the search
 * field in the flyout (searchField.js), the metrics that make room for the
 * flyout, and the dragger that scrolls the canvas. Block shapes are the
 * renderer's business; everything else here is chrome.
 */

import * as Blockly from 'blockly'
import {
    ContinuousMetrics,
    registerContinuousToolbox,
} from '@blockly/continuous-toolbox'
import { ScrollBlockDragger } from '@blockly/plugin-scroll-options'

import {
    ProtoCategory,
    ProtoSearchCategory,
    SEARCH_CATEGORY_KIND,
} from './categories.js'
import { numberShadowTypes } from '../libraries/engine'
import { ContinuousColumnFlyout, ContinuousRowFlyout } from './flyouts.js'
import { installNumberPad } from './numberPad.js'
import { ProtoRenderer } from './proto_renderer/proto_renderer.js'
import { SEARCH_FIELD_KIND, SearchFieldInflater } from './searchField.js'
import { registerStepBlocks } from './stepBlocks.js'
import { ProtoToolbox } from './toolbox.js'

export { SEARCH_CATEGORY_KIND } from './categories.js'

/**
 * The continuous toolbox's metrics (which leave room for the always-open
 * flyout) plus the content-metrics cache the scroll-options plugin needs
 * while a block is being dragged. Each plugin wants to be the workspace's
 * only metrics manager, so this one does both jobs (same code as the
 * plugin's ScrollMetricsManager).
 */
class ProtoMetrics extends ContinuousMetrics {
    useCachedContentMetrics = false
    contentMetrics = null

    /**
     * A hidden flyout takes no room. The plugin assumes its flyout is
     * always open; the phone layout's toolbox drawer closes it.
     */
    getFlyoutMetrics(own) {
        const metrics = super.getFlyoutMetrics(own)
        const flyout = this.workspace_.getFlyout(own)
        if (flyout && !flyout.isVisible()) {
            metrics.width = 0
            metrics.height = 0
        }
        return metrics
    }

    /** A hidden toolbox (the phone layout's drawer, closed) takes no room either. */
    getToolboxMetrics() {
        const metrics = super.getToolboxMetrics()
        const toolbox = this.workspace_.getToolbox()
        // (the toolbox has no isVisible; its div shows it, as in
        // toolboxDrawerHelper.js)
        if (toolbox?.HtmlDiv?.style.display === 'none') {
            metrics.width = 0
            metrics.height = 0
        }
        return metrics
    }

    getContentMetrics() {
        if (this.useCachedContentMetrics && this.contentMetrics) {
            return this.contentMetrics
        }
        this.contentMetrics = super.getContentMetrics()
        return this.contentMetrics
    }
}

/**
 * Workspaces where a drag that starts now must not move anything. Blockly
 * drags whatever is selected, wherever the press was, so a box drag in
 * Multi-select could carry a block along (see clickModes.js).
 * @type {WeakSet<Blockly.WorkspaceSvg>}
 */
export const dragLocks = new WeakSet()

/**
 * The scroll-options dragger (wheel scrolling mid-drag, and the canvas
 * scrolling along when a block is dragged to an edge), except that edge
 * scrolling pauses while the pointer is near a drop target: the trash, the
 * clipboard, and the flyout all sit on the edges, and the canvas would
 * scroll away from under them. On a locked workspace (see dragLocks) a
 * drag moves nothing.
 */
class ProtoBlockDragger extends ScrollBlockDragger {
    /** How far around a drop target edge scrolling already stays off. */
    static NO_SCROLL_MARGIN = 60

    onDragStart(event) {
        this.locked = dragLocks.has(this.workspace)
        if (!this.locked) {
            super.onDragStart(event)
        }
    }

    onDragEnd(event) {
        if (!this.locked) {
            super.onDragEnd(event)
        }
    }

    onDrag(event, totalDelta) {
        if (this.locked) {
            return
        }
        const nearTarget = this.workspace
            .getComponentManager()
            .getComponents(
                Blockly.ComponentManager.Capability.DRAG_TARGET,
                true,
            )
            .some((target) => {
                const rect = target.getClientRect()
                if (!rect) {
                    return false
                }
                const margin = ProtoBlockDragger.NO_SCROLL_MARGIN
                return (
                    event.clientX >= rect.left - margin &&
                    event.clientX <= rect.right + margin &&
                    event.clientY >= rect.top - margin &&
                    event.clientY <= rect.bottom + margin
                )
            })
        ScrollBlockDragger.edgeScrollEnabled = !nearTarget
        if (nearTarget) {
            this.stopAutoScrolling()
        }
        super.onDrag(event, totalDelta)
    }
}

/**
 * Blockly's text fields are edited in a plain <input>; phone keyboards
 * autocorrect and capitalise names in it (a "motor" becomes "Motor").
 * Every such input is told not to, the way CodeMirror's content already is.
 */
const quietTextFieldKeyboards = () => {
    const widgetCreate = Blockly.FieldTextInput.prototype.widgetCreate_
    Blockly.FieldTextInput.prototype.widgetCreate_ = function () {
        const input = widgetCreate.call(this)
        input.setAttribute('autocorrect', 'off')
        input.setAttribute('autocapitalize', 'off')
        input.setAttribute('autocomplete', 'off')
        input.setAttribute('spellcheck', 'false')
        return input
    }
}

/**
 * The block cap (`maxBlocks`) counts the blocks a learner adds, not the
 * numbers in their slots. Every number is a hidden number block in a slot
 * (data/library.js), and Blockly counted those too: one Spin block was
 * three, so a cap of 1 greyed out the Spin block it was meant to allow.
 */
const capCountsRealBlocksOnly = () => {
    const proto = Blockly.Workspace.prototype
    proto.remainingCapacity = function () {
        if (isNaN(this.options.maxBlocks)) {
            return Infinity
        }
        const real = this.getAllBlocks(false).filter(
            (block) => !block.isShadow(),
        )
        return this.options.maxBlocks - real.length
    }
    const isCapacityAvailable = proto.isCapacityAvailable
    proto.isCapacityAvailable = function (typeCounts) {
        const counts = { ...typeCounts }
        for (const type of numberShadowTypes) {
            delete counts[type]
        }
        return isCapacityAvailable.call(this, counts)
    }
}

/**
 * Blockly 12 moves the view whenever something on the canvas takes the
 * focus, which suits the keyboard but not a tap:
 *   - a block, field, connection or note that takes the focus is scrolled
 *     into view, a block with everything under it. That happens on the
 *     press on a block (before Blockly counts it as a drag), when a block
 *     is placed from the panel, and when a dropdown or the Devices pop-up
 *     closes and the focus goes back. Zoomed in on a stack bigger than the
 *     screen, the view jumped to its top.
 *   - the canvas taking the focus with nothing on it focused yet focuses
 *     (and selects) the first block in the program.
 * Now the view moves for the focus only after a key press, and the canvas
 * takes the focus itself.
 */
const noScrollOnFocus = () => {
    let byKey = false
    document.addEventListener('keydown', () => (byKey = true), true)
    for (const type of ['pointerdown', 'wheel']) {
        document.addEventListener(type, () => (byKey = false), true)
    }
    const WorkspaceSvg = Blockly.WorkspaceSvg.prototype
    const restore = WorkspaceSvg.getRestoredFocusableNode
    WorkspaceSvg.getRestoredFocusableNode = function (previous) {
        if (!previous && !this.isFlyout && !byKey) return null
        return restore.call(this, previous)
    }
    const scrollIntoView = WorkspaceSvg.scrollBoundsIntoView
    WorkspaceSvg.scrollBoundsIntoView = function (bounds, padding) {
        if (byKey) scrollIntoView.call(this, bounds, padding)
    }
}

/**
 * A block's warning sign (the linter's, blockLinter.js) as a round button:
 * bigger than Blockly's small triangle, with a white ring and a shadow
 * under it, and its colour (red for an error, yellow for a warning) fading
 * slowly in and out (styles.css). It is pressed to open Issues there
 * (radialMenu.js).
 */
const SIGN_SIZE = 34
/** How much bigger its triangle is than Blockly's. */
const SIGN_SCALE = 1.4
const signButtons = () => {
    const WarningIcon = Blockly.icons.WarningIcon.prototype
    const initView = WarningIcon.initView
    WarningIcon.initView = function (pointerdownListener) {
        if (this.svgRoot) return
        initView.call(this, pointerdownListener)
        const root = this.svgRoot
        const svg = Blockly.utils.dom.createSvgElement
        const middle = SIGN_SIZE / 2
        // Blockly's triangle and mark, made bigger, go on the button
        const sign = [...root.children]
        // (a ring that grows out from it and fades, on an error only)
        svg('circle', { class: 'protoSignHalo', cx: middle, cy: middle, r: middle - 1 }, root)
        svg('circle', { class: 'protoSignShadow', cx: middle, cy: middle + 2, r: middle - 1 }, root)
        svg('circle', { class: 'protoSignBack', cx: middle, cy: middle, r: middle - 1 }, root)
        const Sign = svg('g', { class: 'protoSign', transform: `translate(${middle - 8 * SIGN_SCALE} ${middle - 7.6 * SIGN_SCALE}) scale(${SIGN_SCALE})` }, root)
        Sign.append(...sign)
    }
    WarningIcon.getSize = () => new Blockly.utils.Size(SIGN_SIZE, SIGN_SIZE)
}

/** Registers every Blockly modification. Call once, before any inject. */
export function injectMods() {
    noScrollOnFocus()
    signButtons()
    Blockly.blockRendering.register('proto_renderer', ProtoRenderer)
    quietTextFieldKeyboards()
    // a tap on a number opens the number pad (numberPad.js), never a
    // system prompt or keyboard
    installNumberPad()
    capCountsRealBlocksOnly()
    // step blocks: a dashed edge, and only inside loops
    registerStepBlocks()

    // The always-open toolbox: every category's blocks in one scrolling
    // flyout (see editorPlugins in blocklyHelper.js).
    registerContinuousToolbox()
    // the same toolbox, folding on a second tap of the open tab (toolbox.js)
    Blockly.registry.register(
        Blockly.registry.Type.TOOLBOX,
        'ProtoToolbox',
        ProtoToolbox,
    )
    // after the plugin, which registers its own category class
    Blockly.registry.register(
        Blockly.registry.Type.TOOLBOX_ITEM,
        Blockly.ToolboxCategory.registrationName,
        ProtoCategory,
        true,
    )
    // The search category (see searchCategory in blocklyHelper.js), as a
    // tab like the others, with its field as an item in the flyout.
    Blockly.registry.register(
        Blockly.registry.Type.TOOLBOX_ITEM,
        SEARCH_CATEGORY_KIND,
        ProtoSearchCategory,
        true,
    )
    Blockly.registry.register(
        Blockly.registry.Type.FLYOUT_INFLATER,
        SEARCH_FIELD_KIND,
        SearchFieldInflater,
    )
    Blockly.registry.register(
        Blockly.registry.Type.FLYOUTS_VERTICAL_TOOLBOX,
        'ProtoColumnFlyout',
        ContinuousColumnFlyout,
    )
    Blockly.registry.register(
        Blockly.registry.Type.FLYOUTS_HORIZONTAL_TOOLBOX,
        'ProtoRowFlyout',
        ContinuousRowFlyout,
    )
    Blockly.registry.register(
        Blockly.registry.Type.METRICS_MANAGER,
        'ProtoMetrics',
        ProtoMetrics,
    )
    Blockly.registry.register(
        Blockly.registry.Type.BLOCK_DRAGGER,
        'ProtoBlockDragger',
        ProtoBlockDragger,
        true,
    )
}
