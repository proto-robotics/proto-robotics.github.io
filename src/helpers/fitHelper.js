/*
 * Putting a whole program in view: the part of the canvas that is free
 * (not under the toolbox, its flyout, the scrollbars, or anything laid over
 * the canvas: the blocks-left pill, the drawer tabs on the right edge, the
 * zoom buttons and trash, a host page's own tabs), and the zoom and scroll
 * that put every block there with a margin. The lesson chrome does this
 * after a program loads (`fitOnLoad` in src/lib.js), so a starter program
 * never opens under the flyout or a tab.
 */

import { ComponentManager, Scrollbar, utils } from 'blockly'

/** Space between the program and the free part's edges, in pixels. */
export const FIT_MARGIN = 24

/** How far apart the points that look for things over the canvas are. */
const PROBE_STEP = 16
/** How deep into the canvas from each edge they look, in pixels. */
const PROBE_DEPTH = [6, 40, 80]

/**
 * Whether an element at a point leaves the canvas free there: anything in
 * the workspace's own SVG does (its background, its blocks; its zoom
 * buttons and trash are taken from the workspace itself, see freeArea),
 * as do Blockly's pop-up layers and the toasts, which come and go.
 * Anything else on top of the canvas does not: a pill, a drawer tab, a
 * host page's own tab.
 * @param {Element|null} element The topmost element at the point.
 * @param {SVGSVGElement} svg The workspace's own SVG.
 * @returns {boolean}
 */
const leavesFree = (element, svg) =>
    !element ||
    svg.contains(element) ||
    // an element the canvas is inside is behind it, not over it
    element.contains(svg) ||
    Boolean(
        element.closest(
            '.blocklyDropDownDiv, .blocklyWidgetDiv, .blocklyTooltipDiv, .toast-stack',
        ),
    )

/**
 * Cuts a rectangle back from one side so that it no longer overlaps `box`,
 * the side that loses the least area.
 * @param {{left: number, top: number, right: number, bottom: number}} free
 * @param {DOMRect} box
 * @returns {{left: number, top: number, right: number, bottom: number}}
 */
export const cutAround = (free, box) => {
    const overlaps =
        box.right > free.left &&
        box.left < free.right &&
        box.bottom > free.top &&
        box.top < free.bottom
    if (!overlaps) {
        return free
    }
    const width = free.right - free.left
    const height = free.bottom - free.top
    const options = [
        { side: 'top', to: box.bottom, loss: (box.bottom - free.top) * width },
        { side: 'bottom', to: box.top, loss: (free.bottom - box.top) * width },
        { side: 'left', to: box.right, loss: (box.right - free.left) * height },
        { side: 'right', to: box.left, loss: (free.right - box.left) * height },
    ]
    const best = options.reduce((a, b) => (b.loss < a.loss ? b : a))
    // something that would take more than half of the canvas is not a tab
    // or a pill laid over its edge (a pop-up, a page in transition): it is
    // left out rather than squeezing the program into what remains
    if (best.loss > (width * height) / 2) {
        return free
    }
    return { ...free, [best.side]: best.to }
}

/**
 * The free part of a workspace's canvas, in page pixels: the view the
 * workspace's metrics leave beside the toolbox and flyout, less the
 * scrollbars and whatever is laid over it near its edges.
 * @param {object} workspace A Blockly workspace on the page.
 * @returns {{left: number, top: number, right: number, bottom: number}}
 */
export const freeArea = (workspace) => {
    const svg = workspace.getParentSvg()
    const page = svg.getBoundingClientRect()
    const metrics = workspace.getMetricsManager()
    const absolute = metrics.getAbsoluteMetrics()
    const view = metrics.getViewMetrics()
    const bar = Scrollbar.scrollbarThickness ?? 0
    // (the continuous toolbox's metrics move the view's left edge past the
    // flyout without narrowing it, so its right edge is held to the SVG's)
    let free = {
        left: page.left + absolute.left,
        top: page.top + absolute.top,
        right:
            Math.min(page.right, page.left + absolute.left + view.width) - bar,
        bottom:
            Math.min(page.bottom, page.top + absolute.top + view.height) - bar,
    }
    if (typeof document.elementFromPoint !== 'function') {
        return free
    }
    // the workspace's own controls on the canvas: zoom buttons, trash,
    // clipboard, the selection toggle (each knows its box on the canvas)
    const obstacles = []
    for (const component of workspace
        .getComponentManager()
        .getComponents(ComponentManager.Capability.POSITIONABLE, false)) {
        const box = component.getBoundingRectangle?.()
        if (box) {
            obstacles.push({
                left: page.left + box.left,
                top: page.top + box.top,
                right: page.left + box.right,
                bottom: page.top + box.bottom,
            })
        }
    }
    // and anything laid over it: look along bands inside each edge
    const seen = new Set()
    const probe = (x, y) => {
        const element = document.elementFromPoint(x, y)
        if (!leavesFree(element, svg)) {
            // the whole of what is in the way: a tab, not its label
            seen.add(
                element.closest('button, [role="button"], .drawer-tab') ??
                    element,
            )
        }
    }
    const { left, top, right, bottom } = free
    for (const depth of PROBE_DEPTH) {
        for (let x = left; x <= right; x += PROBE_STEP) {
            probe(x, top + depth)
            probe(x, bottom - depth)
        }
        for (let y = top; y <= bottom; y += PROBE_STEP) {
            probe(left + depth, y)
            probe(right - depth, y)
        }
    }
    for (const element of seen) {
        obstacles.push(element.getBoundingClientRect())
    }
    for (const box of obstacles) {
        free = cutAround(free, box)
    }
    return free
}

/**
 * Whether the whole program fits in the free part of the canvas at a zoom,
 * with the margin all round.
 * @param {object} workspace A Blockly workspace on the page.
 * @param {number} scale
 * @returns {boolean} True for an empty workspace.
 */
export const fitsAt = (workspace, scale) => {
    if (!workspace?.getTopBlocks(false).length) {
        return true
    }
    const free = freeArea(workspace)
    const box = workspace.getBlocksBoundingBox()
    return (
        (box.right - box.left) * scale + 2 * FIT_MARGIN <=
            free.right - free.left &&
        (box.bottom - box.top) * scale + 2 * FIT_MARGIN <=
            free.bottom - free.top
    )
}

/**
 * Zooms and scrolls so the whole program sits in the free part of the
 * canvas, its top left corner FIT_MARGIN in from the free part's: at the
 * starting zoom if it fits there, smaller if it does not (down to the
 * workspace's smallest zoom), never larger. Nothing happens to an empty
 * workspace.
 * @param {object} workspace A Blockly workspace on the page.
 * @param {number} maxScale The zoom not to go past: the starting one.
 * @returns {boolean} Whether there was a program to fit.
 */
export const fitProgram = (workspace, maxScale) => {
    if (!workspace || !workspace.getTopBlocks(false).length) {
        return false
    }
    const free = freeArea(workspace)
    const box = workspace.getBlocksBoundingBox()
    const boxWidth = Math.max(1, box.right - box.left)
    const boxHeight = Math.max(1, box.bottom - box.top)
    const room = (size) => Math.max(1, size - 2 * FIT_MARGIN)
    const minScale = workspace.options.zoomOptions?.minScale ?? 0.3
    const scale = Math.max(
        minScale,
        Math.min(
            maxScale,
            room(free.right - free.left) / boxWidth,
            room(free.bottom - free.top) / boxHeight,
        ),
    )
    if (Math.abs(workspace.scale - scale) > 0.001) {
        workspace.setScale(scale)
    }
    const at = utils.svgMath.wsToScreenCoordinates(
        workspace,
        new utils.Coordinate(box.left, box.top),
    )
    workspace.scroll(
        workspace.scrollX + (free.left + FIT_MARGIN - at.x),
        workspace.scrollY + (free.top + FIT_MARGIN - at.y),
    )
    return true
}
