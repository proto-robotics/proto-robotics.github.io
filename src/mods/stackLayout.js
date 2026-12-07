/*
 * Where stacks go so none lies on another (radialMenu.js slides them
 * there). Plain geometry in workspace units, so it can be tested without a
 * canvas: a stack is its blocks' own outlines, as boxes
 * ({left, right, top, bottom}).
 *
 * A stack that has to move goes, in one move, to the nearest place where
 * it lies on nothing at all: a move straight across or up and down when
 * one is near, at a slant only when that is much nearer, and rather onto
 * the part of the canvas on screen than off it. Each stack moves at most
 * once for a change, so nothing is pushed back and forth.
 */

/** Units two stacks may overlap by and still count as side by side. */
export const OVERLAP_GAP = 4
/** How far apart a stack that moved off ends up. */
export const CLEAR_GAP = 12
/** How much longer a slanted move may be and still lose to a straight one. */
const SLANT_COST = 1.25
/** What each unit of a stack pushed off the screen costs, in units moved. */
const OFF_SCREEN_COST = 3

/**
 * One block's outline as boxes. A block with a mouth (Forever, Repeat,
 * If) is its arms only: the bar over each mouth, the side down it and the
 * bar under the last. Its mouths hold other blocks, measured on their own.
 * @param {{left: number, right: number, top: number, bottom: number}} box
 *     The block, mouths and all.
 * @param {{left: number, top: number, bottom: number}[]} mouths Where each
 *     mouth's room starts (left) and its height.
 */
export const blockBoxes = (box, mouths = []) => {
    const { left, right, top, bottom } = box
    if (!mouths.length) return [{ left, right, top, bottom }]
    const boxes = []
    let y = top
    for (const mouth of [...mouths].sort((a, b) => a.top - b.top)) {
        if (mouth.top > y) boxes.push({ left, right, top: y, bottom: mouth.top })
        boxes.push({ left, right: Math.max(left, mouth.left), top: Math.max(y, mouth.top), bottom: mouth.bottom })
        y = Math.max(y, mouth.bottom)
    }
    if (bottom > y) boxes.push({ left, right, top: y, bottom })
    return boxes
}

export const shifted = (boxes, { x, y }) =>
    boxes.map((b) => ({ left: b.left + x, right: b.right + x, top: b.top + y, bottom: b.bottom + y }))

/** Whether two boxes overlap by more than a touch. */
export const meets = (a, b) =>
    a.left + OVERLAP_GAP < b.right &&
    b.left + OVERLAP_GAP < a.right &&
    a.top + OVERLAP_GAP < b.bottom &&
    b.top + OVERLAP_GAP < a.bottom

/** Whether two stacks (their boxes) lie on each other. */
export const lieOn = (A, B) => A.some((a) => B.some((b) => meets(a, b)))

export const areaOf = (boxes) => boxes.reduce((sum, b) => sum + (b.right - b.left) * (b.bottom - b.top), 0)

export const spanOf = (boxes) => ({
    left: Math.min(...boxes.map((b) => b.left)),
    right: Math.max(...boxes.map((b) => b.right)),
    top: Math.min(...boxes.map((b) => b.top)),
    bottom: Math.max(...boxes.map((b) => b.bottom)),
})

/** How far a span reaches past the view, all sides together. */
const outside = (span, view) =>
    view
        ? Math.max(0, view.left - span.left) +
          Math.max(0, span.right - view.right) +
          Math.max(0, view.top - span.top) +
          Math.max(0, span.bottom - view.bottom)
        : 0

/**
 * The nearest move that leaves a stack lying on none of the others.
 * @param {object[]} A The stack's boxes.
 * @param {object[]} others Every other box it must not lie on.
 * @param {{view?: object}} [options] `view`: the part of the canvas on
 *     screen; a move that takes the stack further off it costs more.
 * @returns {{x: number, y: number}} {0, 0} when it lies on nothing now.
 */
export const clearSpot = (A, others, { view } = {}) => {
    const clear = (way) => {
        const moved = shifted(A, way)
        return !moved.some((a) => others.some((b) => meets(a, b)))
    }
    if (clear({ x: 0, y: 0 })) return { x: 0, y: 0 }
    // the moves that bring one of its boxes just past one of theirs
    const xs = new Set()
    const ys = new Set()
    for (const a of A) {
        for (const b of others) {
            xs.add(b.right + CLEAR_GAP - a.left)
            xs.add(b.left - CLEAR_GAP - a.right)
            ys.add(b.bottom + CLEAR_GAP - a.top)
            ys.add(b.top - CLEAR_GAP - a.bottom)
        }
    }
    const span = spanOf(A)
    const startOff = outside(span, view)
    const cost = (way, slant) =>
        Math.hypot(way.x, way.y) * (slant ? SLANT_COST : 1) +
        OFF_SCREEN_COST * Math.max(0, outside(shifted([span], way)[0], view) - startOff)
    let best = null
    const consider = (way, slant) => {
        const c = cost(way, slant)
        if ((!best || c < best.cost) && clear(way)) best = { way, cost: c }
    }
    // straight moves, nearest first (a nearer one that is clear ends it)
    const straight = [...[...xs].map((x) => ({ x, y: 0 })), ...[...ys].map((y) => ({ x: 0, y }))].sort(
        (p, q) => cost(p, false) - cost(q, false),
    )
    for (const way of straight) {
        if (best && cost(way, false) >= best.cost) break
        consider(way, false)
    }
    // slanted moves: the nearest few each way, combined
    const nearest = (values) => [...values].sort((p, q) => Math.abs(p) - Math.abs(q)).slice(0, 12)
    for (const x of nearest(xs)) {
        for (const y of nearest(ys)) consider({ x, y }, true)
    }
    if (best) return best.way
    // (nothing near is clear: below everything)
    const all = spanOf(others)
    return { x: 0, y: all.bottom + CLEAR_GAP - span.top }
}

/**
 * Where each stack goes so none lies on another. Moves already decided (a
 * dropped stack's) stand. Then, while two stacks lie on each other, one of
 * them moves to its nearest clear place: one that has not moved yet, the
 * smaller of two that have not. A stack moves at most once.
 * @param {{id: string, boxes: object[]}[]} stacks
 * @param {object} [options]
 * @param {Map<string, {x: number, y: number}>} [options.moves] Decided moves.
 * @param {Set<string>} [options.fixed] Stacks that do not move (now).
 * @param {object} [options.view] The part of the canvas on screen.
 * @returns {Map<string, {x: number, y: number}>} Each stack that moves.
 */
export const planLayout = (stacks, { moves = new Map(), fixed = new Set(), view } = {}) => {
    const offset = new Map(stacks.map((s) => [s.id, { ...(moves.get(s.id) ?? { x: 0, y: 0 }) }]))
    const at = (s) => shifted(s.boxes, offset.get(s.id))
    const settled = new Set([...fixed, ...moves.keys()])
    for (let round = 0; round <= stacks.length * 2; round++) {
        let pair = null
        for (let i = 0; i < stacks.length && !pair; i++) {
            for (let j = i + 1; j < stacks.length && !pair; j++) {
                if (lieOn(at(stacks[i]), at(stacks[j]))) pair = [stacks[i], stacks[j]]
            }
        }
        if (!pair) break
        const free = pair.filter((s) => !settled.has(s.id))
        const choices = free.length ? free : pair
        const mover = choices.reduce((small, s) => (areaOf(s.boxes) < areaOf(small.boxes) ? s : small))
        const others = stacks.filter((s) => s !== mover).flatMap(at)
        const way = clearSpot(at(mover), others, { view })
        const now = offset.get(mover.id)
        offset.set(mover.id, { x: now.x + way.x, y: now.y + way.y })
        settled.add(mover.id)
    }
    return new Map([...offset].filter(([, o]) => Math.abs(o.x) > 0.5 || Math.abs(o.y) > 0.5))
}

/**
 * Where a stack just dropped by a drag goes: to its nearest clear place
 * (it moves, not what it was dropped on), unless that is far; then back
 * along the way it was dragged, to the last place there where it lay on
 * nothing (somewhere the learner had it, rather than somewhere new).
 * @param {object[]} A The dropped stack's boxes.
 * @param {object[]} others Every other stack's boxes.
 * @param {object} options
 * @param {{x: number, y: number}[]} [options.path] Where it was during the
 *     drag, as moves from where it is now.
 * @param {number} options.far How far is far, in workspace units.
 * @param {object} [options.view]
 * @returns {{x: number, y: number}}
 */
export const dropMove = (A, others, { path = [], far, view } = {}) => {
    const near = clearSpot(A, others, { view })
    const length = Math.hypot(near.x, near.y)
    if (length <= far) return near
    const back = [...path].reverse().find((way) => !lieOn(shifted(A, way), others))
    return back ?? near
}
