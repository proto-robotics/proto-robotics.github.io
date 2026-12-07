/*
 * Where stacks go so none lies on another (src/mods/stackLayout.js): the
 * moves are short, no stack ends up on another, and nothing is pushed
 * about that did not need to move.
 */
import { describe, expect, test } from 'vitest'

import {
    CLEAR_GAP,
    blockBoxes,
    clearSpot,
    dropMove,
    lieOn,
    planLayout,
    shifted,
} from '../src/mods/stackLayout'

/** A box from its left, top, width and height. */
const box = (left, top, width, height) => ({ left, top, right: left + width, bottom: top + height })
/** A stack of blocks one under another, each `height` tall, at x, y. */
const column = (x, y, widths, height = 40) => widths.map((w, i) => box(x, y + i * height, w, height))
const stack = (id, boxes) => ({ id, boxes })
const length = (way) => Math.hypot(way.x, way.y)

/** Whether, after the moves, any two stacks lie on each other. */
const anyOverlap = (stacks, moves) => {
    const at = (s) => shifted(s.boxes, moves.get(s.id) ?? { x: 0, y: 0 })
    for (let i = 0; i < stacks.length; i++) {
        for (let j = i + 1; j < stacks.length; j++) {
            if (lieOn(at(stacks[i]), at(stacks[j]))) return [stacks[i].id, stacks[j].id]
        }
    }
    return null
}

describe('a block with a mouth is its arms only', () => {
    test('no mouth: one box', () => {
        expect(blockBoxes(box(0, 0, 200, 40))).toEqual([box(0, 0, 200, 40)])
    })

    test('Forever round two blocks: the bar, the side, the bar under', () => {
        const boxes = blockBoxes(box(0, 0, 300, 140), [{ left: 20, top: 30, bottom: 110 }])
        expect(boxes).toEqual([
            { left: 0, right: 300, top: 0, bottom: 30 },
            { left: 0, right: 20, top: 30, bottom: 110 },
            { left: 0, right: 300, top: 110, bottom: 140 },
        ])
    })

    test('If/else: two mouths, a bar between them', () => {
        const boxes = blockBoxes(box(0, 0, 200, 200), [
            { left: 20, top: 30, bottom: 80 },
            { left: 20, top: 110, bottom: 170 },
        ])
        expect(boxes).toHaveLength(5)
        expect(boxes[2]).toEqual({ left: 0, right: 200, top: 80, bottom: 110 })
    })

    test('a stack lying in the room beside the blocks in a mouth is on nothing', () => {
        // Forever, 400 wide at its bars; the block inside it only 150 wide
        const forever = [
            ...blockBoxes(box(0, 0, 400, 140), [{ left: 20, top: 30, bottom: 110 }]),
            box(20, 30, 150, 80),
        ]
        const beside = [box(200, 45, 120, 40)]
        expect(lieOn(beside, forever)).toBe(false)
    })
})

describe('touching is not lying on', () => {
    test('side by side, edges together', () => {
        expect(lieOn([box(0, 0, 100, 40)], [box(100, 0, 100, 40)])).toBe(false)
    })

    test('a few units over the edge still counts as side by side', () => {
        expect(lieOn([box(0, 0, 100, 40)], [box(97, 0, 100, 40)])).toBe(false)
    })

    test('ten units over is lying on', () => {
        expect(lieOn([box(0, 0, 100, 40)], [box(90, 0, 100, 40)])).toBe(true)
    })
})

describe('the nearest clear place', () => {
    test('lying on nothing: no move', () => {
        expect(clearSpot([box(0, 0, 100, 40)], [box(300, 0, 100, 40)])).toEqual({ x: 0, y: 0 })
    })

    test('just over the right edge of another: a short move right', () => {
        const way = clearSpot([box(180, 0, 100, 40)], [box(0, 0, 200, 40)])
        expect(way).toEqual({ x: 20 + CLEAR_GAP, y: 0 })
    })

    test('just over the bottom of another: a short move down', () => {
        const way = clearSpot([box(0, 30, 100, 40)], [box(0, 0, 300, 40)])
        expect(way).toEqual({ x: 0, y: 10 + CLEAR_GAP })
    })

    test('just over the top of another: a short move up', () => {
        const way = clearSpot([box(50, 0, 100, 40)], [box(0, 30, 300, 200)])
        expect(way).toEqual({ x: 0, y: -10 - CLEAR_GAP })
    })

    test('a wide stack across a narrow one: up or down, not all the way across', () => {
        const way = clearSpot([box(0, 100, 500, 40)], [box(200, 80, 60, 40)])
        expect(way.x).toBe(0)
        expect(Math.abs(way.y)).toBeLessThan(80)
    })

    test('a tall stack beside a short one: left or right, not past its whole height', () => {
        const tall = column(0, 0, [100, 100, 100, 100, 100, 100])
        const way = clearSpot(tall, [box(90, 100, 100, 40)])
        expect(way.y).toBe(0)
        expect(Math.abs(way.x)).toBeLessThanOrEqual(10 + CLEAR_GAP)
    })

    test('the move clears every stack near it, not only the one it was on', () => {
        // dropped between two stacks with a narrow gap: neither side fits
        const others = [box(0, 0, 100, 200), box(140, 0, 100, 200)]
        const A = [box(90, 80, 60, 40)]
        const way = clearSpot(A, others)
        expect(lieOn(shifted(A, way), others)).toBe(false)
        // out of the top or bottom of the gap, the nearer, straight
        expect(way.x).toBe(0)
    })

    test('a slant only when it is much nearer', () => {
        // a corner: straight up is blocked by a wall above, straight left by one on the left
        const others = [box(0, 0, 200, 200), box(-400, 150, 400, 400), box(150, -400, 400, 400)]
        const A = [box(180, 180, 60, 40)]
        const way = clearSpot(A, others)
        expect(lieOn(shifted(A, way), others)).toBe(false)
        expect(length(way)).toBeLessThan(120)
    })

    test('rather onto the screen than off it', () => {
        const view = { left: 0, right: 1000, top: 0, bottom: 800 }
        // over another at the left edge of the view: left would go off it
        const way = clearSpot([box(10, 100, 100, 40)], [box(0, 90, 60, 60)], { view })
        expect(way.x).toBeGreaterThanOrEqual(0)
        expect(10 + way.x).toBeGreaterThanOrEqual(0)
    })

    test('crowded all round: still somewhere clear', () => {
        const others = []
        for (let x = 0; x < 5; x++) for (let y = 0; y < 5; y++) others.push(box(x * 110, y * 50, 100, 40))
        const A = [box(220, 100, 100, 40)]
        const way = clearSpot(A, others)
        expect(lieOn(shifted(A, way), others)).toBe(false)
    })
})

describe('a stack dropped by a drag', () => {
    test('it moves, a short way, off what it was dropped on', () => {
        const others = [box(0, 0, 300, 400)]
        const way = dropMove([box(280, 100, 120, 40)], others, { far: 300 })
        expect(way).toEqual({ x: 20 + CLEAR_GAP, y: 0 })
    })

    test('a big stack dropped a little over a small one moves only that little', () => {
        const big = column(0, 0, [300, 300, 300, 300, 300])
        const small = [box(290, 60, 100, 40)]
        const way = dropMove(big, small, { far: 300 })
        expect(length(way)).toBeLessThanOrEqual(10 + CLEAR_GAP)
    })

    test('dropped deep in a big program: back along the way it came when that is nearer', () => {
        const program = [box(0, 0, 1000, 1000)]
        const A = [box(480, 480, 100, 40)]
        // it came from the right, outside the program
        const path = [{ x: 600, y: 0 }, { x: 560, y: 0 }, { x: 400, y: 0 }, { x: 200, y: 0 }, { x: 50, y: 0 }]
        const way = dropMove(A, program, { path, far: 200 })
        expect(lieOn(shifted(A, way), program)).toBe(false)
        expect(way).toEqual({ x: 560, y: 0 })
    })

    test('dropped deep, with no way back: the nearest clear place', () => {
        const program = [box(0, 0, 1000, 600)]
        const A = [box(480, 540, 100, 40)]
        expect(dropMove(A, program, { far: 30 })).toEqual({ x: 0, y: 600 + CLEAR_GAP - 540 })
    })

    test('not far: the nearest clear place, even with a way back', () => {
        const A = [box(180, 0, 100, 40)]
        const path = [{ x: 400, y: 0 }]
        expect(dropMove(A, [box(0, 0, 200, 40)], { path, far: 300 })).toEqual({ x: 20 + CLEAR_GAP, y: 0 })
    })

    test('in the plan: the dropped stack stays where it was put, the others do not move', () => {
        const stacks = [stack('dropped', [box(290, 0, 100, 40)]), stack('program', column(0, 0, [300, 300, 300]))]
        const dropped = dropMove(stacks[0].boxes, stacks[1].boxes, { far: 300 })
        const moves = planLayout(stacks, { moves: new Map([['dropped', dropped]]) })
        expect(moves.has('program')).toBe(false)
        expect(anyOverlap(stacks, moves)).toBeNull()
    })
})

describe('any other overlap', () => {
    test('nothing lies on anything: nothing moves', () => {
        const stacks = [stack('a', [box(0, 0, 100, 40)]), stack('b', [box(200, 0, 100, 40)])]
        expect(planLayout(stacks).size).toBe(0)
    })

    test('a stack grows down onto one under it: the smaller moves, a short way', () => {
        const grown = stack('grown', column(0, 0, [300, 300, 300, 300]))
        const under = stack('under', [box(0, 150, 200, 40)])
        const moves = planLayout([grown, under])
        expect([...moves.keys()]).toEqual(['under'])
        expect(length(moves.get('under'))).toBeLessThan(80)
        expect(anyOverlap([grown, under], moves)).toBeNull()
    })

    test('the smaller moves even when it is the first in the list', () => {
        const small = stack('small', [box(0, 0, 100, 40)])
        const big = stack('big', column(0, 20, [400, 400, 400]))
        const moves = planLayout([small, big])
        expect([...moves.keys()]).toEqual(['small'])
    })

    test('a fixed stack never moves while the other can', () => {
        const small = stack('small', [box(0, 0, 100, 40)])
        const big = stack('big', column(50, 20, [400, 400, 400]))
        const moves = planLayout([small, big], { fixed: new Set(['small']) })
        expect([...moves.keys()]).toEqual(['big'])
        expect(anyOverlap([small, big], moves)).toBeNull()
    })

    test('a row of stacks: moving one does not push it onto the next (no chain)', () => {
        const stacks = [
            stack('a', [box(0, 0, 100, 40)]),
            stack('b', [box(110, 0, 100, 40)]),
            stack('c', [box(220, 0, 100, 40)]),
            stack('grown', column(80, -20, [140, 140], 40)),
        ]
        const moves = planLayout(stacks)
        expect(anyOverlap(stacks, moves)).toBeNull()
        // only the ones it lay on move, and each once
        expect(moves.size).toBeLessThanOrEqual(2)
    })

    test('each stack moves at most once (nothing pushed back and forth)', () => {
        const stacks = [
            stack('a', [box(0, 0, 200, 40)]),
            stack('b', [box(150, 10, 200, 40)]),
            stack('c', [box(300, 20, 200, 40)]),
            stack('d', [box(450, 30, 200, 40)]),
        ]
        const moves = planLayout(stacks)
        expect(anyOverlap(stacks, moves)).toBeNull()
        for (const way of moves.values()) expect(length(way)).toBeLessThan(200)
    })

    test('two stacks exactly on top of each other: one moves, just clear', () => {
        const stacks = [stack('a', column(0, 0, [200, 200])), stack('b', column(0, 0, [200, 200]))]
        const moves = planLayout(stacks)
        expect(moves.size).toBe(1)
        expect(anyOverlap(stacks, moves)).toBeNull()
        expect(length([...moves.values()][0])).toBeLessThanOrEqual(80 + CLEAR_GAP)
    })

    test('a stack dropped into the room in a Forever\'s mouth beside its blocks: no move', () => {
        const forever = stack('forever', [
            ...blockBoxes(box(0, 0, 400, 140), [{ left: 20, top: 30, bottom: 110 }]),
            box(20, 30, 150, 80),
        ])
        const wait = stack('wait', [box(200, 45, 120, 40)])
        expect(planLayout([forever, wait]).size).toBe(0)
    })

    test('a stack lying on a block in a Forever\'s mouth: moves off it, a short way', () => {
        const forever = stack('forever', [
            ...blockBoxes(box(0, 0, 400, 300), [{ left: 20, top: 30, bottom: 270 }]),
            ...column(20, 30, [280, 150, 150, 280, 280, 280]),
        ])
        const wait = stack('wait', [box(100, 110, 120, 40)])
        const moves = planLayout([forever, wait], { fixed: new Set(['forever']) })
        expect(anyOverlap([forever, wait], moves)).toBeNull()
        // out beside the narrow blocks, not right out of the program
        expect(length(moves.get('wait'))).toBeLessThan(120)
    })
})

describe('many stacks at random: always ends with none on another, by short moves', () => {
    // a small fixed random sequence, the same every run
    let seed = 7
    const random = () => {
        seed = (seed * 16807) % 2147483647
        return seed / 2147483647
    }
    for (let run = 0; run < 40; run++) {
        test(`run ${run + 1}`, () => {
            const stacks = []
            const count = 3 + Math.floor(random() * 7)
            for (let i = 0; i < count; i++) {
                const widths = Array.from({ length: 1 + Math.floor(random() * 5) }, () => 80 + Math.floor(random() * 300))
                stacks.push(stack(`s${i}`, column(Math.floor(random() * 800), Math.floor(random() * 600), widths)))
            }
            const moves = planLayout(stacks)
            expect(anyOverlap(stacks, moves)).toBeNull()
            for (const s of stacks) {
                const way = moves.get(s.id)
                if (!way) continue
                // never further than its own size and a gap or two past the
                // stacks around it: nothing sent across the canvas
                expect(length(way)).toBeLessThan(1600)
            }
        })
    }
})
