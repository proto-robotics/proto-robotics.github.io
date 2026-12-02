/*
 * What the number pad (mods/numberPad.js) does with each key, kept apart
 * from the pad's buttons so it can be tested on its own. The pad shows a
 * line of text that keys change; Done reads a number from it, rounds it to
 * the range's step and clamps it into the range, with a sentence that says
 * so when it had to ("Power goes up to 100, so it is 100").
 *
 * A range (kit.js, NumberRange) may leave any part out: no min or max is no
 * bound, no step is any number, no title is "Number".
 */

/** The most digits the pad takes: more is never a number a block needs. */
export const MAX_DIGITS = 8

/**
 * A range with every part filled in.
 * @param {object|null} [range] A NumberRange, or nothing.
 * @returns {{min: number, max: number, step: number, nudge: number, title: string}}
 */
export const fullRange = (range) => {
    const min = Number.isFinite(range?.min) ? range.min : -Infinity
    const max = Number.isFinite(range?.max) ? range.max : Infinity
    const step = Number.isFinite(range?.step) && range.step > 0 ? range.step : 0
    const nudge =
        Number.isFinite(range?.nudge) && range.nudge > 0
            ? range.nudge
            : step >= 1
              ? step
              : 1
    return { min, max, step, nudge, title: range?.title || 'Number' }
}

/**
 * How many decimals a step has: 0 for 1 or 5, 2 for 0.01. A range with no
 * step takes as many as fit.
 * @param {number} step
 * @returns {number}
 */
export const decimalsOf = (step) => {
    if (!step) {
        return MAX_DIGITS
    }
    const text = String(step)
    if (text.includes('e-')) {
        return Number(text.split('e-')[1])
    }
    return text.includes('.') ? text.split('.')[1].length : 0
}

/**
 * Which of the two optional keys the pad shows.
 * @param {object} range A full range.
 * @returns {{point: boolean, minus: boolean}} A point where the step has
 *     decimals (or there is no step), a minus where the range goes below 0.
 */
export const keysFor = (range) => ({
    point: decimalsOf(range.step) > 0,
    minus: range.min < 0,
})

/**
 * A number as the pad shows it: no trailing zeros, no float noise
 * (0.30000000000000004 is 0.3).
 * @param {number} value
 * @returns {string}
 */
export const formatNumber = (value) => {
    if (!Number.isFinite(value)) {
        return '0'
    }
    const rounded = Number(value.toFixed(10))
    return String(Object.is(rounded, -0) ? 0 : rounded)
}

/**
 * Rounds to the range's step, then clamps into it.
 * @param {number} value
 * @param {object} range A full range.
 * @returns {{value: number, clamped: 'min'|'max'|null}}
 */
export const fitToRange = (value, range) => {
    let fitted = value
    if (range.step) {
        fitted = Math.round(fitted / range.step) * range.step
        fitted = Number(fitted.toFixed(decimalsOf(range.step)))
    }
    if (fitted > range.max) {
        return { value: range.max, clamped: 'max' }
    }
    if (fitted < range.min) {
        return { value: range.min, clamped: 'min' }
    }
    return { value: fitted, clamped: null }
}

/**
 * The pad's state when it opens on a value: the value shown, and fresh, so
 * the first digit replaces it rather than adding to it.
 * @param {number} value The slot's number now.
 * @returns {{text: string, fresh: boolean}}
 */
export const startEntry = (value) => ({
    text: formatNumber(Number(value)),
    fresh: true,
})

/** @returns {number} The digits in a line of text. */
const digitCount = (text) => text.replace(/[^0-9]/g, '').length

/**
 * The text as a number, or null when it is not one yet ("", "-", ".").
 * @param {string} text
 * @returns {number|null}
 */
export const readEntry = (text) => {
    if (!/[0-9]/.test(text)) {
        return null
    }
    const value = Number(text)
    return Number.isFinite(value) ? value : null
}

/**
 * The pad's state after a key.
 * @param {{text: string, fresh: boolean}} entry The state before.
 * @param {string} key A digit '0' to '9', '.', '-' (the sign), 'delete',
 *     'less' or 'more' (the steppers).
 * @param {object} range A full range.
 * @param {number} [current] The slot's number, for a stepper pressed while
 *     the line holds no number.
 * @returns {{text: string, fresh: boolean}} The state after.
 */
export const pressKey = (entry, key, range, current = 0) => {
    const keys = keysFor(range)
    const { text, fresh } = entry
    if (/^[0-9]$/.test(key)) {
        if (fresh) {
            return { text: key, fresh: false }
        }
        const sign = text.startsWith('-') ? '-' : ''
        const body = sign ? text.slice(1) : text
        if (body === '0') {
            return { text: sign + key, fresh: false }
        }
        if (digitCount(text) >= MAX_DIGITS) {
            return entry
        }
        const decimals = body.includes('.') ? body.split('.')[1].length : -1
        if (decimals >= decimalsOf(range.step)) {
            return entry
        }
        return { text: text + key, fresh: false }
    }
    if (key === '.') {
        if (!keys.point) {
            return entry
        }
        if (fresh) {
            return { text: '0.', fresh: false }
        }
        if (text.includes('.')) {
            return entry
        }
        const sign = text.startsWith('-') ? '-' : ''
        const body = sign ? text.slice(1) : text
        return { text: sign + (body || '0') + '.', fresh: false }
    }
    if (key === '-') {
        if (!keys.minus) {
            return entry
        }
        // on the number the pad opened with, a minus starts a new number
        // below 0; on a typed one it turns that one around
        if (fresh || text === '0') {
            return { text: '-', fresh: false }
        }
        if (text.startsWith('-')) {
            return { text: text.slice(1), fresh: false }
        }
        return { text: `-${text}`, fresh: false }
    }
    if (key === 'delete') {
        return fresh
            ? { text: '', fresh: false }
            : { text: text.slice(0, -1), fresh: false }
    }
    if (key === 'less' || key === 'more') {
        const base = readEntry(text) ?? current
        const moved = base + (key === 'more' ? range.nudge : -range.nudge)
        return {
            text: formatNumber(fitToRange(moved, range).value),
            fresh: true,
        }
    }
    return entry
}

/**
 * What Done makes of the pad's line.
 * @param {{text: string}} entry
 * @param {object} range A full range.
 * @param {number} current The slot's number before the pad opened: kept
 *     when the line holds no number.
 * @returns {{value: number, clamped: 'min'|'max'|null, message: string|null}}
 *     The number for the slot, and a sentence when it was clamped.
 */
export const finishEntry = (entry, range, current) => {
    const typed = readEntry(entry.text)
    if (typed === null) {
        return { value: Number(current), clamped: null, message: null }
    }
    const { value, clamped } = fitToRange(typed, range)
    return { value, clamped, message: clampMessage(range, clamped) }
}

/**
 * The toast's sentence for a clamped number.
 * @param {object} range A full range.
 * @param {'min'|'max'|null} clamped Which end it was held to.
 * @returns {string|null} "Power goes up to 100, so it is 100".
 */
export const clampMessage = (range, clamped) => {
    if (clamped === 'max') {
        const max = formatNumber(range.max)
        return `${range.title} goes up to ${max}, so it is ${max}`
    }
    if (clamped === 'min') {
        const min = formatNumber(range.min)
        return `${range.title} goes down to ${min}, so it is ${min}`
    }
    return null
}

/**
 * The range as words, for under the pad's title.
 * @param {object} range A full range.
 * @returns {string} "0 to 100", "up to 60", "any number".
 */
export const rangeText = (range) => {
    const min = Number.isFinite(range.min) ? formatNumber(range.min) : null
    const max = Number.isFinite(range.max) ? formatNumber(range.max) : null
    if (min !== null && max !== null) {
        return `${min} to ${max}`
    }
    if (max !== null) {
        return `up to ${max}`
    }
    if (min !== null) {
        return `${min} or more`
    }
    return 'any number'
}
