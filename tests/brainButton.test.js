/*
 * What Send to Brain says and offers (buildBrainButton.js):
 *   - a picked folder that is not a brain is refused in the pop-up, which
 *     stays open so the picker can be opened again, with a small way under
 *     it for an adult to take the folder anyway;
 *   - "Sent" is said only of a brain; the full IDE on a computer still
 *     writes to any folder and calls it saved;
 *   - whatever a press ends in (the note that says Sent, a pop-up that
 *     says a send failed) has a way to choose the drive again;
 *   - the pop-ups name the device the editor runs on, give the two things
 *     to check and one button, and where nothing can be sent they say what
 *     can, with no button that is not on the page.
 * The drive is a stand-in (brainHelper.js's connect, send and watch); what
 * tells a brain from a folder is the real thing.
 */
import { afterEach, beforeAll, describe, expect, test, vi } from 'vitest'

const BRAIN = { name: 'PROTO_BRAIN_V0305' }

const brain = vi.hoisted(() => ({}))
/** The stand-in as it is before each test: a brain plugged in, on a computer. */
const reset = () =>
    Object.assign(brain, {
        device: 'computer',
        state: 'ready',
        handle: { name: 'PROTO_BRAIN_V0305' },
        /** What the next picks hand over: a folder, or an error to throw. */
        picks: [],
        /** The options of every pick, and the drive of every write. */
        pickOptions: [],
        written: [],
        watchOptions: null,
        /** Set to pick, refuse and take with the real brainHelper.js (a stand-in picker and store under it). */
        real: false,
        /** The watch's way to report a state, once a button is built. */
        report: null,
        send: async () => {},
    })
reset()

const helper = vi.hoisted(() => ({}))

vi.mock('../src/helpers/brainHelper', async (importOriginal) => ({
    ...Object.assign(helper, await importOriginal()),
    brainDevice: () => brain.device,
    connectBrain: async (options) => {
        brain.pickOptions.push(options)
        if (brain.real) {
            return helper.connectBrain(options)
        }
        const pick = brain.picks.shift()
        if (pick instanceof Error) {
            throw pick
        }
        return pick
    },
    sendToBrain: async (handle, files) => {
        await brain.send(handle, files)
        brain.written.push(handle)
    },
    watchBrain: (onState, options) => {
        brain.watchOptions = options
        brain.report = onState
        onState(brain.state, brain.state === 'none' || brain.state === 'unsupported' ? null : brain.handle)
        return { refresh: () => {}, stop: () => {} }
    },
}))

const { buildBrainButton, sendEvent } = await import('../src/builders/buildBrainButton')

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

/** Every send event of the test, in order. */
let events = []
const hear = (event) => events.push(event.detail)
window.addEventListener(sendEvent, hear)

afterEach(() => {
    document.body.innerHTML = ''
    events = []
    reset()
    vi.unstubAllGlobals()
    delete window.showDirectoryPicker
    localStorage.clear()
})

/**
 * For the real brainHelper.js: a folder picker that hands over `folders` in
 * turn, and a stand-in for the store it remembers the drive in.
 * @returns {Map} What is remembered, by key.
 */
const realPicker = (folders) => {
    brain.real = true
    const kept = new Map()
    const request = (result) => {
        const made = { result }
        queueMicrotask(() => made.onsuccess?.())
        return made
    }
    const store = {
        get: (key) => request(kept.get(key)),
        put: (value, key) => {
            kept.set(key, value)
            return request(key)
        },
        delete: (key) => {
            kept.delete(key)
            return request()
        },
    }
    vi.stubGlobal('indexedDB', { open: () => request({ transaction: () => ({ objectStore: () => store }) }) })
    window.showDirectoryPicker = async () => folders.shift()
    return kept
}

/** Lets pop-ups open and presses run their course. */
const settle = async () => {
    for (let turn = 0; turn < 5; turn++) {
        await new Promise((resolve) => setTimeout(resolve))
    }
}

/** Puts the button on the page; `lesson` is the lesson chrome. */
const build = ({ lesson = false } = {}) => {
    const element = buildBrainButton({
        getProjectName: () => 'test',
        getProjectFiles: () => [{ name: 'main.py', text: '' }],
        caption: lesson,
    })
    document.body.append(element)
    return element.matches('button') ? element : element.querySelector('button')
}
const press = async (button) => {
    button.click()
    await settle()
}

/** The pop-up on screen, its words, and its buttons other than the corner x. */
const popUp = () => document.querySelector('dialog')
const words = () => popUp().textContent
const buttons = () => [...popUp().querySelectorAll('button:not(.popup-close-button)')]
const named = (label) => buttons().find((button) => button.textContent === label)
/** The note in the corner: its title and the smaller line under it. */
const note = () => {
    const toast = document.querySelector('.toast')
    return toast && { toast, title: toast.querySelector('b').textContent, detail: toast.querySelector('.toast-detail')?.textContent }
}

/** The error a pick is refused with (brainHelper.js). */
const notBrain = (picked) => Object.assign(new Error('That folder is not a brain.'), { name: 'NotBrainError', picked })
const failing = (name) => async () => {
    throw Object.assign(new Error('what the drive said'), { name })
}

describe('a folder that is not a brain', () => {
    test('is refused in the pop-up, which offers the picker again', async () => {
        brain.state = 'none'
        brain.picks = [notBrain('Documents'), { name: 'PROTO_BRAIN_V0412' }]
        const button = build({ lesson: true })
        await press(button)
        named('Choose the Brain').click()
        await settle()

        // said plainly, with the folder's name, and nothing sent or said to be
        const trouble = popUp().querySelector('.popup-trouble')
        expect(trouble.hidden).toBe(false)
        expect(trouble.textContent).toBe(
            'That is not the brain. You picked Documents. Pick the brain. Its name is CIRCUITPY, or starts with PROTO. ' +
                'If you do not see it, check the cable and the switch.',
        )
        // both ways on: the main button, and under it, small, the one for an adult
        expect(named('Choose the Brain').disabled).toBe(false)
        const anyway = named('Use This Folder Anyway')
        expect(anyway.matches('.brain-foot > button.brain-choose-again')).toBe(true)
        expect(anyway.parentElement.textContent).toBe('For an adult: sure that Documents is the brain? Use This Folder Anyway')
        expect(named('Choose the Brain').compareDocumentPosition(anyway) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
        expect(brain.written).toEqual([])
        expect(events).toEqual([])
        expect(note()).toBeNull()
        expect(button.textContent).toBe('Connect Brain')

        // the same button opens the picker again; this time it is the brain
        named('Choose the Brain').click()
        await settle()
        expect(popUp()).toBeNull()
        expect(brain.written).toEqual([{ name: 'PROTO_BRAIN_V0412' }])
        expect(events).toEqual([{ ok: true, brain: 'PROTO_BRAIN_V0412' }])
        expect(button.textContent).toBe('Sent')
        expect(brain.pickOptions).toEqual([{ brainOnly: true }, { brainOnly: true }])
    })

    test('the way to take a folder anyway is there only after a refusal, and goes when the picker opens again', async () => {
        brain.state = 'none'
        brain.picks = [notBrain('Documents'), Object.assign(new Error('closed'), { name: 'AbortError' })]
        await press(build({ lesson: true }))
        expect(named('Use This Folder Anyway')).toBeUndefined()
        named('Choose the Brain').click()
        await settle()
        expect(named('Use This Folder Anyway')).toBeDefined()
        // the picker again, closed this time: no refusal on show, so nothing to take
        named('Choose the Brain').click()
        await settle()
        expect(popUp().querySelector('.popup-trouble').hidden).toBe(true)
        expect(named('Use This Folder Anyway')).toBeUndefined()
    })

    test('an adult can take the refused folder anyway: it is sent to and called the brain, until the brain is chosen again', async () => {
        brain.state = 'none'
        const documents = { name: 'Documents' }
        const drive = { name: 'PROTOBRAIN' }
        const kept = realPicker([documents, drive, documents])
        const button = build({ lesson: true })
        await press(button)
        named('Choose the Brain').click()
        await settle()
        // the default stands: Documents is refused first, and nothing is remembered or sent
        expect(popUp().querySelector('.popup-trouble').textContent).toContain('That is not the brain. You picked Documents.')
        expect(kept.size).toBe(0)
        expect(brain.written).toEqual([])

        named('Use This Folder Anyway').click()
        await settle()
        expect(popUp()).toBeNull()
        expect(kept.get('brain')).toBe(documents)
        expect(localStorage.getItem('proto-brain-anyway')).toBe('Documents')
        expect(brain.written).toEqual([documents])
        expect(events).toEqual([{ ok: true, brain: 'Documents' }])
        // an adult said it is the brain, so it is called one
        expect(button.textContent).toBe('Sent')
        expect(note().title).toBe('Sent to the brain')

        // choosing again from the note: the brain is picked, and Documents is let go of
        note().toast.click()
        await settle()
        expect(words()).toContain('Your programs go to Documents now.')
        named('Choose the Brain').click()
        await settle()
        expect(popUp()).toBeNull()
        expect(kept.get('brain')).toBe(drive)
        expect(localStorage.getItem('proto-brain-anyway')).toBeNull()
        expect(brain.written).toEqual([documents, drive])

        // so Documents is refused again the next time it is picked
        note().toast.click()
        await settle()
        named('Choose the Brain').click()
        await settle()
        expect(popUp().querySelector('.popup-trouble').textContent).toContain('That is not the brain. You picked Documents.')
        expect(kept.get('brain')).toBe(drive)
    })

    test('giving up after a refused pick is a cancelled send', async () => {
        brain.state = 'none'
        brain.picks = [notBrain('Documents')]
        await press(build({ lesson: true }))
        named('Choose the Brain').click()
        await settle()
        popUp().close()
        await settle()
        expect(events).toEqual([{ ok: false, reason: 'cancelled' }])
        expect(brain.written).toEqual([])
    })

    test.each([
        ['a lesson on a computer', { lesson: true }, 'computer', true],
        ['the full IDE in the iPad app', { lesson: false }, 'iPad', true],
        ['a lesson in the iPad app', { lesson: true }, 'iPad', true],
        ['the full IDE on a computer', { lesson: false }, 'computer', false],
    ])('%s: only a brain will do is %s', async (_, chrome, device, brainOnly) => {
        brain.device = device
        brain.state = 'none'
        brain.picks = [BRAIN]
        await press(build(chrome))
        // a remembered folder is checked by the watch, a picked one by the pick
        expect(brain.watchOptions).toEqual({ brainOnly })
        named('Choose the Brain').click()
        await settle()
        expect(brain.pickOptions).toEqual([{ brainOnly }])
    })

    test('in the full IDE on a computer it is written to, and called saved, not sent', async () => {
        brain.handle = { name: 'Downloads' }
        const button = build()
        await press(button)
        expect(brain.written).toEqual([{ name: 'Downloads' }])
        expect(button.textContent).toBe('Saved')
        expect(note().title).toBe('Saved to a folder')
        expect(note().detail).toBe('Downloads is not a brain. Press here to choose the brain.')
        expect(document.body.textContent).not.toContain('Sent')
        // the event is as it was
        expect(events).toEqual([{ ok: true, brain: 'Downloads' }])
    })
})

describe('Sent', () => {
    test('is said of a brain, on the button and in the note', async () => {
        const button = build({ lesson: true })
        await press(button)
        expect(button.textContent).toBe('Sent')
        expect(note().title).toBe('Sent to the brain')
        expect(note().detail).toBe('Not the right brain? Press here.')
    })

    test('is said of a drive whose name cannot be read', async () => {
        brain.handle = { name: '\\' }
        const button = build({ lesson: true })
        await press(button)
        expect(button.textContent).toBe('Sent')
        expect(note().title).toBe('Sent to the brain')
    })

    test('the watch finding the drive that was just picked does not write over it', async () => {
        brain.state = 'none'
        brain.picks = [BRAIN]
        const button = build({ lesson: true })
        await press(button)
        named('Choose the Brain').click()
        await settle()
        // the watch's report comes after the first send, the drive being new to it
        brain.report('ready', BRAIN)
        expect(button.textContent).toBe('Sent')
        expect(button.getAttribute('aria-label')).toBe('Send to Brain: Puts your program on the brain')
        // and once Sent has had its moment the button is itself again
        await new Promise((resolve) => setTimeout(resolve, 1600))
        expect(button.textContent).toBe('Send to Brain')
    })
})

describe('choosing the drive again', () => {
    test('from the note that says Sent: a press on it asks for the drive and sends to the new one', async () => {
        brain.picks = [{ name: 'PROTO_BRAIN_V0412' }]
        const button = build({ lesson: true })
        await press(button)
        expect(popUp()).toBeNull()

        note().toast.click()
        await settle()
        expect(popUp().querySelector('h2').textContent).toBe('Choose the Brain Again')
        expect(words()).toContain('Your programs go to PROTO_BRAIN_V0305 now.')
        named('Choose the Brain').click()
        await settle()

        expect(popUp()).toBeNull()
        expect(brain.pickOptions).toEqual([{ brainOnly: true }])
        expect(brain.written).toEqual([BRAIN, { name: 'PROTO_BRAIN_V0412' }])
        expect(events).toEqual([
            { ok: true, brain: 'PROTO_BRAIN_V0305' },
            { ok: true, brain: 'PROTO_BRAIN_V0412' },
        ])
    })

    test('closing that pop-up changes nothing and sends nothing', async () => {
        const button = build({ lesson: true })
        await press(button)
        note().toast.click()
        await settle()
        popUp().close()
        await settle()
        expect(brain.written).toEqual([BRAIN])
        expect(events).toEqual([{ ok: true, brain: 'PROTO_BRAIN_V0305' }])
        // the next press still goes to the drive it had
        await press(button)
        expect(brain.written).toEqual([BRAIN, BRAIN])
    })

    test.each([
        ['the drive is not there', 'NotFoundError', "Can't Find the Brain"],
        ['writing was not allowed', 'NotAllowedError', 'The Program Was Not Sent'],
        ['writing failed', 'TypeError', 'The Program Was Not Sent'],
    ])('from the pop-up when %s', async (_, error, title) => {
        brain.device = 'iPad'
        brain.send = failing(error)
        brain.picks = [{ name: 'PROTO_BRAIN_V0412' }]
        await press(build({ lesson: true }))
        expect(popUp().querySelector('h2').textContent).toBe(title)

        // the folder is still there, and the way to choose again is too
        brain.send = async () => {}
        named('Choose the Brain Again').click()
        await settle()
        expect(popUp().querySelector('h2').textContent).toBe('Choose the Brain Again')
        named('Choose the Brain').click()
        await settle()
        expect(brain.written).toEqual([{ name: 'PROTO_BRAIN_V0412' }])
        expect(events.at(-1)).toEqual({ ok: true, brain: 'PROTO_BRAIN_V0412' })
    })

    test('Try Again is the same as pressing Send to Brain again', async () => {
        brain.send = failing('NotFoundError')
        await press(build({ lesson: true }))
        brain.send = async () => {}
        named('Try Again').click()
        await settle()
        expect(popUp()).toBeNull()
        expect(events).toEqual([
            { ok: false, reason: 'no_brain' },
            { ok: true, brain: 'PROTO_BRAIN_V0305' },
        ])
    })
})

describe('the words', () => {
    /** The words of the first-time pop-up and of the one for a drive that is not there. */
    const popUps = async (device) => {
        brain.device = device
        brain.state = 'none'
        await press(build({ lesson: true }))
        const first = { words: words(), buttons: buttons().map((button) => button.textContent) }
        popUp().close()
        document.body.innerHTML = ''
        brain.state = 'ready'
        brain.send = failing('NotFoundError')
        await press(build({ lesson: true }))
        // one button, and the way to choose again as a link under it
        const main = buttons().filter((button) => !button.matches('.brain-choose-again'))
        return { first, missing: { words: words(), buttons: main.map((button) => button.textContent) } }
    }

    test('in the iPad app they say iPad, the two things to check, and have one button', async () => {
        const { first, missing } = await popUps('iPad')
        expect(first.words).toContain('Plug the brain into this iPad with its cable.')
        expect(first.words).toContain('Switch the brain on.')
        expect(first.words).toContain('A list of places opens. Tap the brain. Its name is CIRCUITPY, or starts with PROTO. Then tap Open.')
        expect(first.buttons).toEqual(['Choose the Brain'])
        expect(missing.words).toContain('Is the cable in the brain and in this iPad?')
        expect(missing.words).toContain('Is the brain switched on?')
        expect(missing.buttons).toEqual(['Try Again'])
        for (const said of [first.words, missing.words]) {
            expect(said).not.toMatch(/computer|browser|window|USB stick|adult/i)
        }
    })

    test('on a computer they say computer', async () => {
        const { first, missing } = await popUps('computer')
        expect(first.words).toContain('Plug the brain into this computer with its cable.')
        expect(first.words).toContain(
            'A window opens. Pick the brain in it. Its name is CIRCUITPY, or starts with PROTO. Then let the browser use it.',
        )
        expect(first.buttons).toEqual(['Choose the Brain'])
        expect(missing.words).toContain('Is the cable in the brain and in this computer?')
        expect(missing.buttons).toEqual(['Try Again'])
        for (const said of [first.words, missing.words]) {
            expect(said).not.toMatch(/iPad|tap /i)
        }
    })

    test('how to know the brain is said in the words made from the names the check takes, and no one label is given as the brain\'s', async () => {
        for (const device of ['iPad', 'tablet', 'computer']) {
            const { first, missing } = await popUps(device)
            document.body.innerHTML = ''
            expect(first.words).toContain(helper.brainNameWords())
            for (const said of [first.words, missing.words]) {
                expect(said).not.toContain('PROTO_BRAIN')
            }
        }
    })

    test('a write the iPad refused says so in iPad words, with what the drive said kept small', async () => {
        brain.device = 'iPad'
        brain.send = failing('NotAllowedError')
        await press(build({ lesson: true }))
        expect(words()).toContain('This iPad was not allowed to write to the brain.')
        expect(words()).toContain('Is the cable in the brain and in this iPad?')
        expect(popUp().querySelector('.brain-detail').textContent).toBe('what the drive said')
        expect(note().detail).toBe('This iPad was not allowed to write to the brain.')
    })

    test('a browser that was not allowed is asked to allow it, not to check a cable', async () => {
        brain.send = failing('NotAllowedError')
        await press(build({ lesson: true }))
        expect(words()).toContain('The browser was not allowed to write to the brain. Try again and allow it.')
        expect(words()).not.toContain('cable')
    })

    test('a browser that cannot send says what can, and points to no button a lesson does not have', async () => {
        brain.state = 'unsupported'
        const button = build({ lesson: true })
        expect(button.nextElementSibling.textContent).toBe('This browser cannot send')
        await press(button)
        expect(popUp().querySelector('h2').textContent).toBe('This Browser Cannot Send')
        expect(words()).toContain(
            'This browser cannot send a program to the brain. To send one, use the iPad app, or Chrome or Edge on a computer.',
        )
        expect(words()).not.toMatch(/Save|Export|download/i)
        expect(buttons()).toEqual([])
        expect(events).toEqual([{ ok: false, reason: 'other' }])
    })

    test('the full IDE, which has Export, still points to it', async () => {
        brain.state = 'unsupported'
        await press(build())
        expect(words()).toContain('Chrome or Edge on a computer.')
        expect(words()).toContain('Export still downloads the project.')
    })
})
