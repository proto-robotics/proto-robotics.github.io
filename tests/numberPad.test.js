/*
 * Numbers on blocks: each slot's range in the make library (kit.js `num`,
 * engine.js `slotRange`), what each key of the number pad does
 * (helpers/numberEntry.js), and the pad itself on a real workspace
 * (mods/numberPad.js): it opens instead of a prompt, titled with the slot,
 * and Done clamps with a toast.
 */
import { afterEach, beforeAll, describe, expect, test, vi } from 'vitest'
import * as Blockly from 'blockly'

import { defineBlocks } from './program'
import { injectMods } from '../src/mods/mods.js'
import { numbersToSlots, slotRange } from '../src/libraries/engine'
import { num, ranges } from '../src/libraries/kit'
import {
    finishEntry,
    fullRange,
    keysFor,
    pressKey,
    rangeText,
    startEntry,
} from '../src/helpers/numberEntry'
import { openNumberPad, openPad, rangeOfField } from '../src/mods/numberPad'

// the first workspace on the page takes seconds to build in jsdom
vi.setConfig({ testTimeout: 30000 })

beforeAll(() => {
    defineBlocks()
    injectMods()
})

/** Presses keys one after another from a starting value. */
const type = (range, value, keys) => {
    let entry = startEntry(value)
    for (const key of keys) {
        entry = pressKey(entry, key, range, value)
    }
    return entry
}

describe('ranges', () => {
    test('num takes min, max and step, a range, or a function of the block', () => {
        expect(num('power', 50, 0, 100, 1).numberRange).toEqual({ min: 0, max: 100, step: 1 })
        expect(num('power', 50, ranges.power).numberRange).toBe(ranges.power)
        const byUnit = () => ranges.degrees
        expect(num('amount', 1, byUnit).numberRange).toBe(byUnit)
        expect(num('a', 0).numberRange).toBeUndefined()
    })

    test("make's slots: power 0 to 100, seconds 0 to 60, degrees by the unit dropdown", () => {
        const spin = (unit) => ({ type: 'motorSpin', getFieldValue: (name) => (name === 'unit' ? unit : null) })
        expect(slotRange(spin('seconds'), 'power')).toMatchObject({ min: 0, max: 100, title: 'Power' })
        expect(slotRange(spin('seconds'), 'amount')).toMatchObject({ min: 0, max: 60, title: 'Seconds' })
        expect(slotRange(spin('degrees'), 'amount')).toMatchObject({ min: 0, max: 3600, title: 'Degrees' })
        expect(slotRange({ type: 'wait' }, 'time')).toMatchObject({ max: 60, title: 'Seconds' })
        expect(slotRange({ type: 'curveFor' }, 'left')).toMatchObject({ max: 100, title: 'Left power' })
        expect(slotRange({ type: 'repeatFor' }, 'function')).toMatchObject({ step: 1, title: 'Times' })
        // arithmetic takes any number
        expect(slotRange({ type: 'arithmetic' }, 'a')).toBeNull()
    })
})

describe('the keys', () => {
    const power = fullRange(ranges.power)
    const seconds = fullRange(ranges.seconds)
    const any = fullRange(null)

    test('a point only where decimals are allowed, a minus only where negatives are', () => {
        expect(keysFor(power)).toEqual({ point: false, minus: false })
        expect(keysFor(seconds)).toEqual({ point: true, minus: false })
        expect(keysFor(any)).toEqual({ point: true, minus: true })
        // a key the range has no use for does nothing
        expect(type(power, 50, ['4', '.', '5']).text).toBe('45')
        expect(type(power, 50, ['-', '4']).text).toBe('4')
    })

    test('the first digit replaces the number; later ones add to it', () => {
        expect(type(power, 50, ['7']).text).toBe('7')
        expect(type(power, 50, ['7', '5']).text).toBe('75')
        expect(type(seconds, 1, ['0', '.', '2', '5', '9']).text).toBe('0.25')
    })

    test('Delete clears the number first, then takes one digit back', () => {
        expect(type(power, 50, ['delete']).text).toBe('')
        expect(type(power, 50, ['8', '5', 'delete']).text).toBe('8')
    })

    test('the steppers move by the nudge and stay in range', () => {
        expect(type(power, 50, ['more']).text).toBe('60')
        expect(type(power, 95, ['more']).text).toBe('100')
        expect(type(power, 5, ['less']).text).toBe('0')
        expect(type(seconds, 1.5, ['more']).text).toBe('2.5')
        // after a step the next digit starts again
        expect(type(power, 50, ['more', '3']).text).toBe('3')
    })

    test('minus turns the number around', () => {
        expect(type(any, 5, ['-', '5']).text).toBe('-5')
        expect(type(any, 5, ['4', '-']).text).toBe('-4')
        expect(type(any, 5, ['4', '-', '-']).text).toBe('4')
    })

    test('Done clamps into the range and says so', () => {
        expect(finishEntry(type(power, 50, ['5', '0', '0']), power, 50)).toEqual({
            value: 100,
            clamped: 'max',
            message: 'Power goes up to 100, so it is 100',
        })
        expect(finishEntry(type(seconds, 1, [...'600000']), seconds, 1)).toMatchObject({
            value: 60,
            message: 'Seconds goes up to 60, so it is 60',
        })
        expect(finishEntry(type(power, 50, ['7', '5']), power, 50)).toEqual({ value: 75, clamped: null, message: null })
        // nothing typed keeps the number it had
        expect(finishEntry(type(power, 50, ['delete']), power, 50).value).toBe(50)
    })

    test('the range in words', () => {
        expect(rangeText(power)).toBe('0 to 100')
        expect(rangeText(any)).toBe('any number')
    })
})

describe('the pad on a workspace', () => {
    let workspace
    afterEach(() => {
        Blockly.DropDownDiv.hideWithoutAnimation()
        workspace?.dispose()
        document.body.innerHTML = ''
    })

    /** A workspace with one Spin block, as a program loads it. */
    const spinBlock = (fields = {}) => {
        const div = document.createElement('div')
        document.body.append(div)
        workspace = Blockly.inject(div, { renderer: 'proto_renderer' })
        const spin = Blockly.serialization.blocks.append(
            numbersToSlots({ type: 'motorSpin', fields: { power: 50, amount: 1, unit: 'seconds', ...fields } }),
            workspace,
        )
        return spin
    }
    const slotField = (block, name) => block.getInputTargetBlock(name).getField('operation')

    test('a number field opens the pad, titled with its slot, and never a prompt', () => {
        const prompt = vi.spyOn(window, 'prompt').mockImplementation(() => null)
        const spin = spinBlock()
        const field = slotField(spin, 'power')
        field.showEditor_()
        const pad = Blockly.DropDownDiv.getContentDiv().querySelector('.number-pad')
        expect(pad).toBe(openPad()?.element)
        expect(pad.querySelector('.number-pad-title').textContent).toBe('Power')
        expect(pad.querySelector('.number-pad-range').textContent).toBe('0 to 100')
        // whole numbers from 0: no point and no minus key
        const labels = [...pad.querySelectorAll('button')].map((b) => b.textContent)
        expect(labels).not.toContain('.')
        expect(labels).toEqual(expect.arrayContaining(['Delete', 'Done', '−10', '+10']))
        expect(prompt).not.toHaveBeenCalled()
        expect(document.querySelector('input')).toBeNull()
        prompt.mockRestore()
    })

    test('500 power becomes 100, with a toast that says why', () => {
        const spin = spinBlock()
        const field = slotField(spin, 'power')
        const pad = openNumberPad(field)
        for (const key of '500') pad.press(key)
        pad.done()
        expect(field.getValue()).toBe(100)
        expect(document.querySelector('.toast-text b').textContent).toBe('Power goes up to 100, so it is 100')
    })

    test("600000 seconds becomes the slot's maximum; degrees has its own", () => {
        const spin = spinBlock()
        const seconds = slotField(spin, 'amount')
        expect(rangeOfField(seconds).title).toBe('Seconds')
        let pad = openNumberPad(seconds)
        for (const key of '600000') pad.press(key)
        pad.done()
        expect(seconds.getValue()).toBe(60)

        spin.setFieldValue('degrees', 'unit')
        expect(rangeOfField(seconds)).toMatchObject({ title: 'Degrees', max: 3600 })
        pad = openNumberPad(seconds)
        for (const key of '720') pad.press(key)
        pad.done()
        expect(seconds.getValue()).toBe(720)
    })

    test('a tap outside keeps what was typed; Escape keeps the old number', () => {
        const spin = spinBlock()
        const field = slotField(spin, 'power')
        let pad = openNumberPad(field)
        pad.press('7')
        Blockly.DropDownDiv.hideWithoutAnimation()
        expect(field.getValue()).toBe(7)

        pad = openNumberPad(field)
        pad.press('9')
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
        expect(field.getValue()).toBe(7)
        expect(document.querySelector('.number-pad')).toBeNull()
    })

    test('the keyboard types into the pad', () => {
        const spin = spinBlock()
        const field = slotField(spin, 'power')
        openNumberPad(field)
        for (const key of ['3', '5', 'Enter']) {
            document.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }))
        }
        expect(field.getValue()).toBe(35)
    })

    test('a number block that takes any number gets a minus and a point', () => {
        const div = document.createElement('div')
        document.body.append(div)
        workspace = Blockly.inject(div, { renderer: 'proto_renderer' })
        const sum = Blockly.serialization.blocks.append(numbersToSlots({ type: 'arithmetic', fields: { a: 1, b: 2, op: '+' } }), workspace)
        const field = slotField(sum, 'a')
        const pad = openNumberPad(field)
        expect(pad.element.querySelector('.number-pad-title').textContent).toBe('Number')
        const labels = [...pad.element.querySelectorAll('button')].map((b) => b.textContent)
        expect(labels).toEqual(expect.arrayContaining(['.', '−']))
        pad.press('-')
        pad.press('.')
        pad.press('5')
        pad.done()
        expect(field.getValue()).toBe(-0.5)
    })
})
