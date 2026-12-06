/*
 * The Send to Brain button tells the page how every send went
 * (buildBrainButton.js): a `proto-ide:send` event on the window, with
 * `{ ok: true, brain }` or `{ ok: false, reason }`, reason one of no_brain,
 * not_allowed, write_failed, cancelled and other. PROTO Learn's
 * src/classroom/sendWatch.ts listens for exactly this. The brain itself is
 * a stand-in here (brainHelper.js mocked): a drive that is there, is not,
 * refuses, or fails.
 */
import { afterEach, beforeAll, describe, expect, test, vi } from 'vitest'

const brain = vi.hoisted(() => ({
    state: 'ready',
    handle: { name: 'PROTO_BRAIN_V0305' },
    send: async () => {},
    connect: async () => ({ name: 'PROTO_BRAIN_V0305' }),
}))

// the drive is the stand-in; what tells a brain from a folder is the real thing
vi.mock('../src/helpers/brainHelper', async (importOriginal) => ({
    ...(await importOriginal()),
    brainDevice: () => 'computer',
    connectBrain: () => brain.connect(),
    sendToBrain: (...args) => brain.send(...args),
    watchBrain: (onState) => {
        onState(brain.state, brain.state === 'none' || brain.state === 'unsupported' ? null : brain.handle)
        return { refresh: () => {}, stop: () => {} }
    },
}))

const { buildBrainButton, sendEvent, sendReason } = await import('../src/builders/buildBrainButton')

beforeAll(() => {
    // jsdom has no modal dialogs
    HTMLDialogElement.prototype.showModal ??= function () {
        this.open = true
    }
    HTMLDialogElement.prototype.close ??= function () {
        this.open = false
        this.dispatchEvent(new Event('close'))
    }
})

afterEach(() => {
    document.body.innerHTML = ''
    brain.state = 'ready'
    brain.send = async () => {}
})

/** Presses Send to Brain and resolves with the event's detail. */
const pressSend = (options = {}) =>
    new Promise((resolve) => {
        const element = buildBrainButton({
            getProjectName: () => 'test',
            getProjectFiles: () => [{ name: 'main.py', text: '' }],
            ...options,
        })
        document.body.append(element)
        const button = element.matches('button') ? element : element.querySelector('button')
        window.addEventListener(sendEvent, (event) => resolve(event.detail), { once: true })
        button.click()
    })

describe('proto-ide:send', () => {
    test('a send that works names the brain', async () => {
        expect(await pressSend()).toEqual({ ok: true, brain: 'PROTO_BRAIN_V0305' })
    })

    test('a drive with no name is still a send that worked', async () => {
        brain.handle = { uri: 'content://x' }
        expect(await pressSend()).toEqual({ ok: true })
        brain.handle = { name: 'PROTO_BRAIN_V0305' }
    })

    test.each([
        ['NotFoundError', 'no_brain'],
        ['NotAllowedError', 'not_allowed'],
        ['AbortError', 'cancelled'],
        ['TypeError', 'write_failed'],
    ])('a write that throws %s is %s', async (name, reason) => {
        brain.send = async () => {
            const error = new Error('no')
            error.name = name
            throw error
        }
        expect(await pressSend()).toEqual({ ok: false, reason })
        expect(sendReason({ name })).toBe(reason)
    })

    test('a program with a block that cannot run on the brain is other', async () => {
        expect(await pressSend({ getBlockers: () => ['Maze blocks only run in the maze.'] })).toEqual({
            ok: false,
            reason: 'other',
        })
    })

    test('a browser that cannot write to a drive is other', async () => {
        brain.state = 'unsupported'
        expect(await pressSend()).toEqual({ ok: false, reason: 'other' })
    })

    test('closing the connect pop-up is cancelled', async () => {
        brain.state = 'none'
        const detail = pressSend()
        await new Promise((resolve) => setTimeout(resolve))
        document.querySelector('dialog').close()
        expect(await detail).toEqual({ ok: false, reason: 'cancelled' })
    })

    test('the event comes before the toast', async () => {
        const seen = []
        const observer = new MutationObserver(() => {
            if (document.querySelector('.toast')) seen.push('toast')
        })
        observer.observe(document.body, { childList: true, subtree: true })
        window.addEventListener(sendEvent, () => seen.push('event'), { once: true })
        await pressSend()
        await new Promise((resolve) => setTimeout(resolve))
        observer.disconnect()
        expect(seen[0]).toBe('event')
    })
})

describe('what happens next', () => {
    test('the button says it in its label, and with a caption under it', () => {
        brain.state = 'none'
        const element = buildBrainButton({ getProjectName: () => '', getProjectFiles: () => [], caption: true })
        expect(element.className).toBe('brain-send')
        const button = element.querySelector('button')
        expect(button.textContent).toBe('Connect Brain')
        expect(button.getAttribute('aria-label')).toBe('Connect Brain: First time: connect the brain')
        expect(element.querySelector('.brain-caption').textContent).toBe('First time: connect the brain')
    })

    test('without a caption it is the button alone, as in the full IDE', () => {
        const element = buildBrainButton({ getProjectName: () => '', getProjectFiles: () => [] })
        expect(element.tagName).toBe('BUTTON')
        expect(element.textContent).toBe('Send to Brain')
        expect(element.getAttribute('aria-label')).toBe('Send to Brain: Puts your program on the brain')
    })
})
