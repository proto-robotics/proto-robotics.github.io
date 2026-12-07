/*
 * Notes: sticky notes on the canvas (Blockly's workspace comments), each of
 * which can point at a block. Hover near a note's edge and a handle shows
 * at the nearest of its snap points (a quarter, half and three quarters
 * along each side); drag the handle onto a block and the note is linked to
 * it, drawn as a line from that point on the note to the block's nearest
 * edge. Drop it on the open canvas to unlink. A linked note's text goes
 * into the block's Python as a comment.
 *
 * Blockly saves the notes themselves; the links are saved beside them
 * under `noteLinks`, as [{ note, block, side, t }].
 */

import * as Blockly from 'blockly'
import { pythonGenerator } from 'blockly/python'

const { Coordinate, Size } = Blockly.utils
const svg = (name, attributes, parent) =>
    Blockly.utils.dom.createSvgElement(name, attributes, parent)

/** Where along each side a note's snap points are. */
const SNAP_FRACTIONS = [0.25, 0.5, 0.75]
const SIDES = ['top', 'right', 'bottom', 'left']
/** How close to a note's edge, in screen pixels, its handle shows. */
const EDGE_BAND = 14

/** @type {WeakMap<object, Map<string, {block: string, side: string, t: number}>>} */
const linksByWorkspace = new WeakMap()
const linksOf = (workspace) => {
    let links = linksByWorkspace.get(workspace)
    if (!links) {
        links = new Map()
        linksByWorkspace.set(workspace, links)
    }
    return links
}

// ---- geometry, in workspace units ------------------------------------------

/** @returns {{x: number, y: number, w: number, h: number}} */
const noteRect = (note) => {
    const { x, y } = note.getRelativeToSurfaceXY()
    const { width, height } = note.getSize()
    return { x, y, w: width, h: height }
}

/** The block's own outline, without the blocks under it or inside it. */
const blockRect = (block) => {
    const { left, top, right, bottom } =
        block.getBoundingRectangleWithoutChildren()
    return { x: left, y: top, w: right - left, h: bottom - top }
}

/** The point a fraction `t` along one side of a rectangle. */
const pointOn = (rect, side, t) => {
    switch (side) {
        case 'top':
            return { x: rect.x + rect.w * t, y: rect.y }
        case 'bottom':
            return { x: rect.x + rect.w * t, y: rect.y + rect.h }
        case 'left':
            return { x: rect.x, y: rect.y + rect.h * t }
        default:
            return { x: rect.x + rect.w, y: rect.y + rect.h * t }
    }
}

const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y)

/** @returns {{side: string, t: number, x: number, y: number}} The snap point nearest p. */
const nearestSnap = (rect, p) =>
    SIDES.flatMap((side) =>
        SNAP_FRACTIONS.map((t) => ({ side, t, ...pointOn(rect, side, t) })),
    ).reduce((best, point) =>
        distance(point, p) < distance(best, p) ? point : best,
    )

/** The point on a rectangle's edge nearest p (p may be inside it). */
const nearestOnEdge = (rect, p) => {
    const x = Math.min(Math.max(p.x, rect.x), rect.x + rect.w)
    const y = Math.min(Math.max(p.y, rect.y), rect.y + rect.h)
    const inside = x === p.x && y === p.y
    if (!inside) {
        return { x, y }
    }
    // inside: out to the nearest side
    const gaps = [
        [p.y - rect.y, { x, y: rect.y }],
        [rect.y + rect.h - p.y, { x, y: rect.y + rect.h }],
        [p.x - rect.x, { x: rect.x, y }],
        [rect.x + rect.w - p.x, { x: rect.x + rect.w, y }],
    ]
    return gaps.reduce((best, gap) => (gap[0] < best[0] ? gap : best))[1]
}

/** Whether the segment a-b crosses the rectangle (Liang-Barsky). */
const crosses = (a, b, rect) => {
    const dx = b.x - a.x
    const dy = b.y - a.y
    let t0 = 0
    let t1 = 1
    for (const [p, q] of [
        [-dx, a.x - rect.x],
        [dx, rect.x + rect.w - a.x],
        [-dy, a.y - rect.y],
        [dy, rect.y + rect.h - a.y],
    ]) {
        if (p === 0) {
            if (q < 0) return false
            continue
        }
        const r = q / p
        if (p < 0) {
            if (r > t1) return false
            if (r > t0) t0 = r
        } else {
            if (r < t0) return false
            if (r < t1) t1 = r
        }
    }
    return t0 < t1
}

/**
 * The shortest way from any of `starts` to any of `ends` that does not go
 * through the rectangles: straight where it can, otherwise from corner to
 * corner of the ones in the way (a search over the corners that can see
 * each other, from all the starts at once). Only the rectangles near
 * count, so it stays quick while things move.
 * @returns {{from: object, to: object, turns: object[]} | null} The way
 *     found (its start, end and the turning points between), or null.
 */
const shortestWay = (starts, ends, rectangles, { startCost = () => 0, endCost = () => 0 } = {}) => {
    // a segment may run along a rectangle's edge, not go into it
    const solid = rectangles.map((rect) => ({
        x: rect.x + 1,
        y: rect.y + 1,
        w: rect.w - 2,
        h: rect.h - 2,
    }))
    const clear = (p, q) => !solid.some((rect) => crosses(p, q, rect))
    const corners = rectangles
        .flatMap((rect) => [
            { x: rect.x, y: rect.y },
            { x: rect.x + rect.w, y: rect.y },
            { x: rect.x, y: rect.y + rect.h },
            { x: rect.x + rect.w, y: rect.y + rect.h },
        ])
        .filter((corner) => !solid.some((rect) => contains(rect, corner)))
    const nodes = [...starts, ...corners, ...ends]
    const firstEnd = starts.length + corners.length
    // (a start's own cost, and an end's added when it is reached, keep the
    // ones in use unless another way is clearly shorter)
    const cost = nodes.map((_, i) => (i < starts.length ? startCost(starts[i]) : Infinity))
    const back = nodes.map(() => -1)
    const done = nodes.map(() => false)
    const reached = nodes.map(() => false)
    for (;;) {
        let at = -1
        for (let i = 0; i < nodes.length; i++) {
            if (!done[i] && cost[i] < Infinity && (at < 0 || cost[i] < cost[at])) at = i
        }
        if (at < 0) return null
        if (at >= firstEnd && !reached[at]) {
            // its own cost on top, then it waits its turn again
            reached[at] = true
            cost[at] += endCost(nodes[at])
            continue
        }
        if (at >= firstEnd) {
            const path = [nodes[at]]
            for (let i = back[at]; i >= 0; i = back[i]) path.unshift(nodes[i])
            return { from: path[0], to: path[path.length - 1], turns: path.slice(1, -1) }
        }
        done[at] = true
        // (no start goes on through another start)
        for (let next = starts.length; next < nodes.length; next++) {
            if (done[next] || next === at) continue
            const through = cost[at] + distance(nodes[at], nodes[next])
            if (through < cost[next] && clear(nodes[at], nodes[next])) {
                cost[next] = through
                back[next] = at
            }
        }
    }
}

/** How round a link's turns are, at most (workspace units). */
const TURN_RADIUS = 30

/**
 * A path through points: straight runs, with each turn rounded (no more
 * than halfway along the runs either side), so it never swings out past
 * the way it goes, however long the runs are.
 */
const curveThrough = (points) => {
    let d = `M ${points[0].x} ${points[0].y}`
    for (let i = 1; i < points.length - 1; i++) {
        const before = points[i - 1]
        const at = points[i]
        const after = points[i + 1]
        const toward = (p, length) => {
            const gap = distance(at, p) || 1
            return { x: at.x + ((p.x - at.x) * length) / gap, y: at.y + ((p.y - at.y) * length) / gap }
        }
        const radius = Math.min(TURN_RADIUS, distance(at, before) / 2, distance(at, after) / 2)
        const enter = toward(before, radius)
        const leave = toward(after, radius)
        d += ` L ${enter.x} ${enter.y} Q ${at.x} ${at.y} ${leave.x} ${leave.y}`
    }
    const last = points[points.length - 1]
    return `${d} L ${last.x} ${last.y}`
}

/** How many points a drawn link is kept as, to move it smoothly. */
const SAMPLES = 48
/** A path element to measure curves with (never on the page). */
const measurer = document.createElementNS('http://www.w3.org/2000/svg', 'path')
/** Points evenly along a path. */
const sampleCurve = (d) => {
    measurer.setAttribute('d', d)
    const length = measurer.getTotalLength()
    return Array.from({ length: SAMPLES }, (_, i) => {
        const point = measurer.getPointAtLength((length * i) / (SAMPLES - 1))
        return { x: point.x, y: point.y }
    })
}
/** How far apart two drawings of a link are, on average. */
const meanGap = (a, b) => a.reduce((sum, point, i) => sum + distance(point, b[i]), 0) / a.length
/** A way between two drawings: t from 0 (a) to 1 (b). */
const between = (a, b, t) => a.map((point, i) => ({ x: point.x + (b[i].x - point.x) * t, y: point.y + (b[i].y - point.y) * t }))
/** How quickly a link eases to its new way (ms to go about two thirds). */
const EASE_MS = 70
/** How much shorter another way must be to take over from the one in use. */
const STICK = 18

/** How far a link keeps from the blocks it goes round. */
const LINK_CLEARANCE = 14

const contains = (rect, p, margin = 0) =>
    p.x >= rect.x - margin &&
    p.x <= rect.x + rect.w + margin &&
    p.y >= rect.y - margin &&
    p.y <= rect.y + rect.h + margin

// ---- the program's Python -------------------------------------------------

let pythonPatched = false
/**
 * Puts each linked note's text above its block's Python, as # lines.
 * Blockly's generator calls scrub_ for every block it writes.
 */
const patchPython = () => {
    if (pythonPatched) {
        return
    }
    pythonPatched = true
    const scrub = pythonGenerator.scrub_
    pythonGenerator.scrub_ = function (block, code, thisOnly) {
        const out = scrub.call(this, block, code, thisOnly)
        if (block.outputConnection || !block.workspace) {
            return out
        }
        const notes = [...linksOf(block.workspace)]
            .filter(([, link]) => link.block === block.id)
            .map(([id]) => block.workspace.getCommentById?.(id))
            .filter((note) => note && note.getText().trim())
        if (!notes.length) {
            return out
        }
        const lines = notes
            .flatMap((note) => note.getText().trim().split('\n'))
            .map((line) => `# ${line}\n`)
            .join('')
        return lines + out
    }
}

// The links are saved with the workspace, after the blocks and notes they
// join (a lower priority loads later).
Blockly.serialization.registry.register('noteLinks', {
    priority: 10,
    save: (workspace) => {
        const links = [...linksOf(workspace)].map(([note, link]) => ({
            note,
            ...link,
        }))
        return links.length ? links : null
    },
    load: (state, workspace) => {
        const links = linksOf(workspace)
        links.clear()
        for (const { note, block, side, t } of Array.isArray(state)
            ? state
            : []) {
            if (SIDES.includes(side) && typeof t === 'number') {
                links.set(note, { block, side, t })
            }
        }
    },
    clear: (workspace) => linksOf(workspace).clear(),
})

/**
 * Adds an empty note in the middle of what the canvas shows.
 * @param {object} workspace
 * @returns {object} The note.
 */
export const addNote = (workspace) => {
    const view = workspace.getMetricsManager().getViewMetrics(true)
    const note = new Blockly.comments.RenderedWorkspaceComment(workspace)
    const size = new Size(180, 110)
    note.setSize(size)
    note.moveTo(
        new Coordinate(
            view.left + (view.width - size.width) / 2,
            view.top + (view.height - size.height) / 2,
        ),
    )
    note.setPlaceholderText?.('Write a note, then drag its link to a block')
    return note
}

/** Each started workspace's redraw, for a link made in code (addNoteBy). */
const refreshers = new WeakMap()

/** How far a note added by a block stands off it, and from other things. */
const NOTE_GAP = 36
const CLEAR = 10

const overlaps = (a, b) =>
    a.x < b.x + b.w + CLEAR &&
    b.x < a.x + a.w + CLEAR &&
    a.y < b.y + b.h + CLEAR &&
    b.y < a.y + a.h + CLEAR

/**
 * Adds a note by a block, linked to it. It goes on the side of the block
 * nearest `near` (where the menu was, in workspace units), or the next
 * nearest side when that spot has a block or a note on it. With no side
 * clear, it goes on the nearest side and moves out from the block until
 * it is off every other note. The snap point on its edge nearest the
 * block is joined to it.
 * @param {Blockly.WorkspaceSvg} workspace
 * @param {Blockly.BlockSvg} block
 * @param {{x: number, y: number}} [near] Defaults to the block's right.
 * @returns {Blockly.comments.RenderedWorkspaceComment} The note.
 */
export const addNoteBy = (workspace, block, near) => {
    const note = addNote(workspace)
    const by = blockRect(block)
    const { width: w, height: h } = note.getSize()
    const point = near ?? { x: by.x + by.w + 1, y: by.y + by.h / 2 }
    // along a side, the note lines up with the menu, within the block
    const alongX = Math.min(Math.max(point.x - w / 2, by.x - w / 2), by.x + by.w - w / 2)
    const alongY = Math.min(Math.max(point.y - h / 2, by.y + by.h / 2 - h + 12), by.y + by.h / 2 - 12)
    const sides = [
        { gap: Math.abs(point.x - (by.x + by.w)), x: by.x + by.w + NOTE_GAP, y: alongY, out: [1, 0] },
        { gap: Math.abs(point.x - by.x), x: by.x - NOTE_GAP - w, y: alongY, out: [-1, 0] },
        { gap: Math.abs(point.y - by.y), x: alongX, y: by.y - NOTE_GAP - h, out: [0, -1] },
        { gap: Math.abs(point.y - (by.y + by.h)), x: alongX, y: by.y + by.h + NOTE_GAP, out: [0, 1] },
    ].sort((a, b) => a.gap - b.gap)

    const blocks = workspace.getTopBlocks(false).map((top) => {
        const { left, top: y, right, bottom } = top.getBoundingRectangle()
        return { x: left, y, w: right - left, h: bottom - y }
    })
    const notes = workspace
        .getTopComments(false)
        .filter((other) => other !== note)
        .map(noteRect)
    const spot = (side) => ({ x: side.x, y: side.y, w, h })
    const clear = (rect, things) => !things.some((thing) => overlaps(rect, thing))

    let place = sides.map(spot).find((rect) => clear(rect, [...blocks, ...notes]))
    if (!place) {
        // every side has something on it: the nearest, moved out past notes
        const side = sides[0]
        place = spot(side)
        for (let step = 0; step < 12 && !clear(place, notes); step++) {
            place = {
                ...place,
                x: place.x + side.out[0] * (w + CLEAR + 8) + side.out[1] * 0,
                y: place.y + side.out[1] * (h + CLEAR + 8),
            }
        }
    }
    note.moveTo(new Coordinate(place.x, place.y))
    linkNote(workspace, note, block)
    return note
}

/**
 * Links a note to a block, from the snap point on its edge nearest the
 * block (in place of any link it had).
 */
export const linkNote = (workspace, note, block) => {
    const rect = noteRect(note)
    const middle = { x: rect.x + rect.w / 2, y: rect.y + rect.h / 2 }
    const snap = nearestSnap(rect, nearestOnEdge(blockRect(block), middle))
    linksOf(workspace).set(note.id, { block: block.id, side: snap.side, t: snap.t })
    refreshers.get(workspace)?.()
}

/**
 * Whether notes are linked from their ring (the simplified menu,
 * radialMenu.js) instead of by dragging their bar or edge handle: the
 * menu is on for the editor the workspace is in (the page's body has the
 * class, or a library editor's root does).
 */
const ringLinks = (workspace) => Boolean(workspace.getParentSvg?.()?.closest('.simplified'))

/** Whether a note points at a block. */
export const noteLinked = (workspace, note) => linksOf(workspace).has(note.id)

/** Takes a note's link off; the note stays where it is. */
export const unlinkNote = (workspace, note) => {
    linksOf(workspace).delete(note.id)
    refreshers.get(workspace)?.()
}

/**
 * Starts the notes' links on an editable workspace: the lines, the edge
 * handle, and linking by dragging it.
 * @param {object} workspace
 * @param {() => void} onChange Called when a link is made or undone, so the
 *     program is saved and its Python written again.
 * @returns {() => void} Stops.
 */
export const startNotes = (workspace, onChange) => {
    patchPython()
    const links = linksOf(workspace)
    const lines = svg('g', { class: 'protoNoteLinks' })
    workspace.getCanvas().insertBefore(lines, workspace.getCanvas().firstChild)
    // links to a block inside another (in a C-shape or a socket) cross the
    // blocks round it, so they go over the blocks, with an outline
    const linesOver = svg('g', { class: 'protoNoteLinks protoNoteLinks--over' })
    workspace.getBubbleCanvas().insertBefore(linesOver, workspace.getBubbleCanvas().firstChild)
    const overlay = svg(
        'g',
        { class: 'protoNoteOverlay' },
        workspace.getBubbleCanvas(),
    )
    const handle = svg('circle', { class: 'protoNoteHandle', r: 7 }, overlay)
    handle.style.display = 'none'
    const draft = svg(
        'line',
        { class: 'protoNoteLink protoNoteDraft' },
        overlay,
    )
    draft.style.display = 'none'

    const notes = () => workspace.getTopComments(false)
    const toWorkspace = (event) =>
        Blockly.utils.svgMath.screenToWsCoordinates(
            workspace,
            new Coordinate(event.clientX, event.clientY),
        )

    /** Draws every link again; drops the links whose note or block is gone. */
    // what each link was last drawn as, and its slide if one is running
    const shown = new Map()
    let slideFrame = 0
    const draw = () => {
        placeBars?.()
        lines.replaceChildren()
        linesOver.replaceChildren()
        let dropped = false
        let sliding = false
        const now = performance.now()
        for (const [id, link] of links) {
            const note = workspace.getCommentById(id)
            const block = workspace.getBlockById(link.block)
            if (
                !note ||
                !block ||
                note.isDeadOrDying() ||
                block.isDeadOrDying()
            ) {
                links.delete(id)
                dropped = true
                continue
            }
            // The shortest clear way from any snap point on the note to any
            // point round the block that is not against another block: so
            // the line leaves from the side that is really nearer, and
            // goes round blocks (and the note) in its way. It keeps (and
            // saves) the snap point it leaves from.
            const rect = noteRect(note)
            const by = blockRect(block)
            const near = (r) =>
                r.x < Math.max(rect.x + rect.w, by.x + by.w) + 300 &&
                r.x + r.w > Math.min(rect.x, by.x) - 300 &&
                r.y < Math.max(rect.y + rect.h, by.y + by.h) + 300 &&
                r.y + r.h > Math.min(rect.y, by.y) - 300
            // a block inside another: the blocks it sits in are crossed (by a
            // lane), not gone round. Only those: the blocks before one in its
            // stack are in the way like any other. Each holder's lane runs
            // up and down when what it holds is in a socket, across when it
            // is in a C-shape's mouth.
            const inner = Boolean(block.getSurroundParent())
            const round = new Set()
            const laneAcross = new Map()
            for (let child = block, up = block.getSurroundParent(); up; child = up, up = up.getSurroundParent()) {
                round.add(up)
                // the block of this holder's that `child` is in (it may be
                // further down a stack in the mouth)
                let top = child
                while (top.getParent() && top.getParent() !== up) top = top.getParent()
                laneAcross.set(up, !top.outputConnection)
            }
            // What is in the way, with the blocks in `laned` crossed by a lane
            // in line with the linked block (and not gone round): solid but
            // for that lane, so the line comes straight in and crosses none
            // of their words.
            const obstaclesWith = (laned, flip = false) => {
                const blocks = workspace
                    .getAllBlocks(false)
                    .filter(
                        (other) =>
                            other !== block &&
                            !laned.has(other) &&
                            !other.isShadow() &&
                            !other.isInsertionMarker(),
                    )
                    .map(blockRect)
                    .filter(near)
                    .map((r) => ({
                        x: r.x - LINK_CLEARANCE,
                        y: r.y - LINK_CLEARANCE,
                        w: r.w + LINK_CLEARANCE * 2,
                        h: r.h + LINK_CLEARANCE * 2,
                    }))
                for (const up of laned) {
                    const r = blockRect(up)
                    const parts = (laneAcross.get(up) ?? !block.outputConnection) !== flip
                        ? [
                              { x: r.x, y: r.y, w: r.w, h: by.y - r.y },
                              { x: r.x, y: by.y + by.h, w: r.w, h: r.y + r.h - (by.y + by.h) },
                          ]
                        : [
                              { x: r.x, y: r.y, w: by.x - r.x, h: r.h },
                              { x: by.x + by.w, y: r.y, w: r.x + r.w - (by.x + by.w), h: r.h },
                          ]
                    for (const part of parts) {
                        if (part.w > 1 && part.h > 1 && near(part)) blocks.push(part)
                    }
                }
                return blocks
            }
            const starts = SIDES.flatMap((side) =>
                SNAP_FRACTIONS.map((t) => ({ side, t, ...pointOn(rect, side, t) })),
            )
            // the side and the end in use stay, unless another way is
            // shorter by more than STICK: no flicking between two near ties
            const used = shown.get(id)
            const search = (laned, flip = false) => {
                const others = obstaclesWith(laned, flip)
                const ends = SIDES.flatMap((side) =>
                    [0.1, 0.3, 0.5, 0.7, 0.9].map((t) => ({ key: `${side}:${t}`, ...pointOn(by, side, t) })),
                ).filter(
                    (point) =>
                        !others.some((r) => contains({ x: r.x + 1, y: r.y + 1, w: r.w - 2, h: r.h - 2 }, point)),
                )
                return (
                    (ends.length &&
                        shortestWay(starts, ends, [...others, rect, by], {
                            startCost: (start) =>
                                start.side === link.side && start.t === link.t ? 0 : STICK,
                            endCost: (end) => (used?.end === end.key ? 0 : STICK),
                        })) ||
                    null
                )
            }
            // First with lanes through the blocks it is in only. Packed in a
            // stack with no way in from over or under it, then in from the
            // side along its own row (crossing only its holder's words);
            // last, down through the blocks over it in the stack.
            let way = search(round)
            if (!way && inner) {
                way = search(round, true)
            }
            if (!way && inner) {
                const stack = new Set(round)
                for (let up = block.getParent(); up; up = up.getParent()) stack.add(up)
                way = search(stack)
            }
            const fallback = nearestSnap(rect, nearestOnEdge(by, { x: rect.x + rect.w / 2, y: rect.y + rect.h / 2 }))
            const snap = way?.from ?? fallback
            if (snap.side !== link.side || snap.t !== link.t) {
                links.set(id, { ...link, side: snap.side, t: snap.t })
            }
            const from = { x: snap.x, y: snap.y }
            const turns = way?.turns ?? []
            const to = way?.to ?? nearestOnEdge(by, from)
            const layer = inner ? linesOver : lines
            // The line eases toward its new way each frame, all the time
            // (no snapping on small changes and sliding on big ones), and
            // its two ends are held on the note and the block exactly.
            const target = sampleCurve(curveThrough([from, ...turns, to]))
            let state = shown.get(id)
            if (!state) {
                state = { points: target, time: now }
            } else {
                // (one frame at most: after a still spell the first step is not a jump)
                const step = Math.min(now - state.time, 17)
                const eased = between(state.points, target, 1 - Math.exp(-step / EASE_MS))
                const last = SAMPLES - 1
                const head = { x: target[0].x - eased[0].x, y: target[0].y - eased[0].y }
                const tail = { x: target[last].x - eased[last].x, y: target[last].y - eased[last].y }
                state.points = eased.map((point, i) => ({
                    x: point.x + head.x * (1 - i / last) + tail.x * (i / last),
                    y: point.y + head.y * (1 - i / last) + tail.y * (i / last),
                }))
                state.time = now
                if (meanGap(state.points, target) > 0.4) sliding = true
            }
            state.end = way?.to?.key ?? null
            shown.set(id, state)
            const drawn = state.points
            const d = `M ${drawn.map((point) => `${point.x} ${point.y}`).join(' L ')}`
            const tips = [drawn[0], drawn[drawn.length - 1]]
            if (inner) {
                // a white outline under it, to see it over the blocks
                svg('path', { class: 'protoNoteLinkHalo', d }, layer)
                for (const end of tips) {
                    svg('circle', { class: 'protoNoteEndHalo', cx: end.x, cy: end.y, r: 6 }, layer)
                }
            }
            svg('path', { class: 'protoNoteLink', d }, layer)
            for (const end of tips) {
                svg('circle', { class: 'protoNoteEnd', cx: end.x, cy: end.y, r: 4 }, layer)
            }
        }
        // the drawings of links that are gone go too
        for (const id of shown.keys()) {
            if (!links.has(id)) shown.delete(id)
        }
        if (sliding && !slideFrame) {
            slideFrame = requestAnimationFrame(() => {
                slideFrame = 0
                draw()
            })
        }
        if (dropped) {
            onChange()
        }
    }

    // ---- the handle on a note's edge
    let hover = null // { note, snap }
    const showHandle = (event) => {
        if (linking) {
            return
        }
        // (the simplified menu links a note from its ring, radialMenu.js)
        if (ringLinks(workspace)) {
            hover = null
            handle.style.display = 'none'
            return
        }
        // a note (or anything) being dragged, or a press held: no handle
        // left behind (Blockly does not count every note drag as a drag)
        if (workspace.isDragging() || event.buttons) {
            hover = null
            handle.style.display = 'none'
            return
        }
        const p = toWorkspace(event)
        const band = EDGE_BAND / workspace.scale
        hover = null
        for (const note of notes()) {
            const rect = noteRect(note)
            const inner = {
                x: rect.x + band,
                y: rect.y + band,
                w: rect.w - 2 * band,
                h: rect.h - 2 * band,
            }
            if (
                contains(rect, p, band) &&
                !(inner.w > 0 && inner.h > 0 && contains(inner, p))
            ) {
                hover = { note, snap: nearestSnap(rect, p) }
                break
            }
        }
        if (hover) {
            handle.setAttribute('cx', hover.snap.x)
            handle.setAttribute('cy', hover.snap.y)
            handle.style.display = ''
        } else {
            handle.style.display = 'none'
        }
    }

    // ---- dragging the handle onto a block
    let linking = null // { note, side, t, target }
    const blockAt = (p) => {
        const found = workspace
            .getAllBlocks(false)
            .filter(
                (block) => !block.isShadow() && contains(blockRect(block), p),
            )
        // the innermost: the smallest block under the pointer
        return (
            found.sort((a, b) => {
                const ra = blockRect(a)
                const rb = blockRect(b)
                return ra.w * ra.h - rb.w * rb.h
            })[0] ?? null
        )
    }
    const setTarget = (block) => {
        if (linking.target === block) {
            return
        }
        linking.target?.getSvgRoot()?.classList.remove('protoNoteTarget')
        linking.target = block
        block?.getSvgRoot()?.classList.add('protoNoteTarget')
    }

    const onHandleDown = (event) => {
        if (!hover) {
            return
        }
        event.stopPropagation()
        event.preventDefault()
        handle.setPointerCapture(event.pointerId)
        const { note, snap } = hover
        linking = { note, side: snap.side, t: snap.t, target: null, from: { x: event.clientX, y: event.clientY }, moved: false }
        draft.setAttribute('x1', snap.x)
        draft.setAttribute('y1', snap.y)
        draft.setAttribute('x2', snap.x)
        draft.setAttribute('y2', snap.y)
        draft.style.display = ''
    }
    const onHandleMove = (event) => {
        if (!linking) {
            return
        }
        const p = toWorkspace(event)
        draft.setAttribute('x2', p.x)
        draft.setAttribute('y2', p.y)
        handle.setAttribute('cx', p.x)
        handle.setAttribute('cy', p.y)
        setTarget(blockAt(p))
        if (Math.hypot(event.clientX - linking.from.x, event.clientY - linking.from.y) > 6) linking.moved = true
    }
    const onHandleUp = (event) => {
        if (!linking) {
            return
        }
        const { note, side, t, target, moved } = linking
        setTarget(null)
        linking = null
        draft.style.display = 'none'
        handle.style.display = 'none'
        handle.releasePointerCapture?.(event.pointerId)
        // a press let go where it began (a tap on the bar) changes nothing
        if (!moved) {
            return
        }
        if (target) {
            links.set(note.id, { block: target.id, side, t })
        } else {
            links.delete(note.id)
        }
        draw()
        onChange()
    }
    handle.addEventListener('pointerdown', onHandleDown)
    handle.addEventListener('pointermove', onHandleMove)
    handle.addEventListener('pointerup', onHandleUp)
    handle.addEventListener('pointercancel', onHandleUp)

    // ---- a bar down each note's left side: a press on it starts a link
    // from there (a touch screen has no hover to bring the edge handle)
    /** The bar's width on screen (for a finger), and the note's top bar it starts under. */
    const BAR_PX = 22
    const TOP_BAR = 24
    const bars = new Map()
    const grabBar = (event, note) => {
        // (a press on it moves the note, and a tap opens its ring)
        if (event.button !== 0 || ringLinks(workspace)) return
        // (not the note's own drag, nor its ring)
        event.stopPropagation()
        event.preventDefault()
        const rect = noteRect(note)
        const p = toWorkspace(event)
        // the snap point down the left side nearest the press
        const t = SNAP_FRACTIONS.reduce((best, each) =>
            Math.abs(rect.y + rect.h * each - p.y) < Math.abs(rect.y + rect.h * best - p.y) ? each : best,
        )
        const snap = { side: 'left', t, ...pointOn(rect, 'left', t) }
        hover = { note, snap }
        handle.setAttribute('cx', snap.x)
        handle.setAttribute('cy', snap.y)
        handle.style.display = ''
        onHandleDown(event)
    }
    /** The least room a note keeps for its words, in workspace units. */
    const MIN_WORDS = 56
    /** Makes a note as tall as its words (no corner to drag it bigger). */
    const fitNote = (note) => {
        if (note.isDeadOrDying() || note.isCollapsed?.()) return
        const words = note.getSvgRoot().querySelector('textarea')
        if (!words) return
        // (its height let go for a moment, to measure all of its words)
        const was = words.style.height
        words.style.height = '0px'
        const needs = Math.max(MIN_WORDS, Math.ceil(words.scrollHeight) + 6)
        words.style.height = was
        const size = note.getSize()
        const height = TOP_BAR + needs
        if (Math.abs(size.height - height) < 1) return
        // (no undo step of its own: the typing that made it is the edit)
        Blockly.Events.disable()
        try {
            note.setSize(new Blockly.utils.Size(size.width, height))
        } finally {
            Blockly.Events.enable()
        }
        placeBars()
        draw()
    }

    // (var: draw, above, calls it)
    var placeBars = () => {
        const unit = 1 / workspace.scale
        for (const note of notes()) {
            const root = note.getSvgRoot()
            let bar = bars.get(note.id)
            if (!bar || bar.parentNode !== root) {
                // the bar, the link handle on it (as the one that is dragged),
                // with a link in it, and grip dots over and under it
                bar = svg('g', { class: 'protoNoteBar' }, root)
                svg('title', {}, bar)
                svg('rect', { class: 'protoNoteBar__back', x: 0 }, bar)
                for (let i = 0; i < 6; i++) svg('circle', { class: 'protoNoteBar__grip' }, bar)
                svg('circle', { class: 'protoNoteBar__dot' }, bar)
                const icon = svg('g', { class: 'protoNoteBar__icon' }, bar)
                svg('path', { d: 'M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71' }, icon)
                svg('path', { d: 'M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71' }, icon)
                bar.addEventListener('pointerdown', (event) => grabBar(event, note))
                bars.set(note.id, bar)
                // the note grows (and shrinks) to its words as they are typed
                root.querySelector('textarea')?.addEventListener('input', () => fitNote(note))
                requestAnimationFrame(() => fitNote(note))
            }
            bar.querySelector('title').textContent = ringLinks(workspace)
                ? 'Tap the note to link it to a block'
                : 'Drag to a block to link this note'
            // just over the note's text box (under its resize corner)
            const text = root.querySelector(':scope > .blocklyCommentForeignObject')
            if (text && bar.previousSibling !== text) text.after(bar)
            // the same size on screen at any zoom, and the words right of it
            const width = BAR_PX * unit
            const height = Math.max(0, note.getSize().height - TOP_BAR)
            const back = bar.querySelector('.protoNoteBar__back')
            back.setAttribute('y', TOP_BAR)
            back.setAttribute('width', width)
            back.setAttribute('height', height)
            const cx = width / 2
            const cy = TOP_BAR + height / 2
            const roomy = height > 34 * unit
            const dot = bar.querySelector('.protoNoteBar__dot')
            dot.setAttribute('cx', cx)
            dot.setAttribute('cy', cy)
            dot.setAttribute('r', 8 * unit)
            dot.setAttribute('stroke-width', 2.5 * unit)
            dot.style.display = roomy ? '' : 'none'
            const icon = bar.querySelector('.protoNoteBar__icon')
            const size = 10 * unit
            icon.setAttribute('transform', `translate(${cx - size / 2} ${cy - size / 2}) scale(${size / 24})`)
            icon.style.display = roomy ? '' : 'none'
            // three dots over the handle and three under, where there is room
            const grips = bar.querySelectorAll('.protoNoteBar__grip')
            grips.forEach((grip, i) => {
                const step = (i % 3) + 1
                const y = cy + (i < 3 ? -1 : 1) * (8 + 7 * step) * unit
                grip.setAttribute('cx', cx)
                grip.setAttribute('cy', y)
                grip.setAttribute('r', 1.6 * unit)
                grip.style.display = y > TOP_BAR + 3 * unit && y < TOP_BAR + height - 3 * unit ? '' : 'none'
            })
            const words = root.querySelector('textarea')
            if (words) words.style.paddingLeft = `${width + 6}px`
        }
        for (const [id, bar] of bars) {
            if (!workspace.getCommentById(id)) {
                bar.remove()
                bars.delete(id)
            }
        }
    }

    // ---- keeping the lines on things as they move
    const parent = workspace.getParentSvg()
    let frame = 0
    const follow = () => {
        draw()
        frame = requestAnimationFrame(follow)
    }
    const onDown = (event) => {
        // a press that is not on the handle (a note's drag, say) hides it
        if (event.target !== handle && !linking) {
            hover = null
            handle.style.display = 'none'
        }
        if (!frame && links.size) {
            frame = requestAnimationFrame(follow)
        }
    }
    const onUp = () => {
        cancelAnimationFrame(frame)
        frame = 0
        draw()
    }
    parent.addEventListener('pointermove', showHandle)
    parent.addEventListener('pointerdown', onDown, true)
    window.addEventListener('pointerup', onUp, true)
    const onEvent = (event) => {
        if (event.type === Blockly.Events.VIEWPORT_CHANGE) {
            return
        }
        draw()
    }
    workspace.addChangeListener(onEvent)
    draw()
    refreshers.set(workspace, () => {
        draw()
        onChange()
    })

    return () => {
        cancelAnimationFrame(slideFrame)
        refreshers.delete(workspace)
        cancelAnimationFrame(frame)
        parent.removeEventListener('pointermove', showHandle)
        parent.removeEventListener('pointerdown', onDown, true)
        window.removeEventListener('pointerup', onUp, true)
        workspace.removeChangeListener(onEvent)
        lines.remove()
        linesOver.remove()
        overlay.remove()
    }
}
