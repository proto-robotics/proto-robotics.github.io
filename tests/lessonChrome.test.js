/*
 * The library's mountEditor with `chrome: 'lesson'` (src/lib.js,
 * BuildEmbedContent.js) next to the default full chrome: what the toolbar
 * holds, Clear asking first and Undo bringing the program back, the
 * blocks-left count, the bigger places to tap, the flyout folding after a
 * drag, and the Devices pop-up (Done, only the toolbox's kinds, a typed
 * name kept, remove asking first). Also the free-area arithmetic that
 * `fitOnLoad` uses (fitHelper.js).
 */
import { afterEach, describe, expect, test, vi } from 'vitest'

vi.setConfig({ testTimeout: 30000 })

// what jsdom has not got: the editor watches sizes and the phone layout
globalThis.ResizeObserver ??= class {
    constructor(callback) {
        this.callback = callback
    }
    observe() {
        setTimeout(() => this.callback([]))
    }
    unobserve() {}
    disconnect() {}
}
window.matchMedia ??= () => ({
    matches: false,
    addEventListener() {},
    removeEventListener() {},
    addListener() {},
    removeListener() {},
})
// text is measured on a canvas (Blockly) and with ranges (CodeMirror)
HTMLCanvasElement.prototype.getContext = function () {
    return { font: '', measureText: (text) => ({ width: String(text).length * 7 }) }
}
Range.prototype.getClientRects ??= () => []
Range.prototype.getBoundingClientRect ??= () => new DOMRect()
HTMLDialogElement.prototype.showModal ??= function () {
    this.open = true
}
HTMLDialogElement.prototype.close ??= function () {
    this.open = false
    this.dispatchEvent(new Event('close'))
}

const Blockly = await import('blockly')
const { mountEditor } = await import('../src/lib.js')
const { hitAreaOf } = await import('../src/mods/hitAreas.js')
const { cutAround } = await import('../src/helpers/fitHelper.js')
const { numbersToSlots } = await import('../src/libraries/engine.js')

const wait = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms))
/** Waits until a condition holds (Blockly delivers its events a moment later), up to 3s. */
const until = async (condition) => {
    for (let waited = 0; waited < 3000 && !condition(); waited += 10) {
        await wait(10)
    }
    return condition()
}

/** A program of one Spin block, as a lesson saves it. */
const spinProgram = {
    devices: [{ kind: 'drive_motor', name: 'fan', port: '0', direction: '1' }],
    blocks: {
        languageVersion: 0,
        blocks: [numbersToSlots({ type: 'motorSpin', x: 20, y: 20, fields: { name: 'fan', way: 'forward', power: 50, amount: 2, unit: 'seconds' } })],
    },
}

let editor = null
afterEach(async () => {
    // let the editor's own timers (a toolbox refresh, a refit) run out first
    await wait(100)
    editor?.destroy()
    editor = null
    document.body.innerHTML = ''
})

/** Mounts an editor in a container on the page, and lets it settle. */
const mount = async (options) => {
    const container = document.createElement('div')
    document.body.append(container)
    editor = await mountEditor(container, { toolbox: ['Motor', 'Time'], ...options })
    await wait(10)
    return editor
}
const toolbarWords = (root) =>
    [...root.querySelectorAll('tool-bar > *')].map((element) =>
        element.matches('input') ? 'input' : element.textContent.trim(),
    )

describe('the full chrome (the default) is the IDE as it was', () => {
    test('project name, Export, Import, Cheatsheet, Clear; Disable and Note on the canvas', async () => {
        const { element } = await mount({ maxBlocks: 3 })
        expect(toolbarWords(element)).toEqual(['input', 'Send to Brain', 'Export', 'Import', 'Cheatsheet', 'Clear'])
        expect(element.querySelector('.canvas-corner-buttons')).not.toBeNull()
        expect(element.querySelector('.brain-caption')).toBeNull()
        expect(element.classList.contains('embed-lesson')).toBe(false)
        // the count is the pill over the canvas
        const pill = element.querySelector('.block-canvas-wrap > #block-capacity')
        expect(pill.className).toBe('on-canvas')
        expect(pill.textContent).toBe('You have 3 blocks left.')
        expect(hitAreaOf(Blockly.getMainWorkspace())).toBe(0)
    })
})

describe("chrome: 'lesson'", () => {
    test('Send to Brain first with what happens next, Undo, Clear, and the count as words', async () => {
        const { element } = await mount({ chrome: 'lesson', maxBlocks: 2 })
        const bar = element.querySelector('tool-bar')
        expect(bar.children[0].className).toBe('brain-send')
        expect(bar.querySelector('#brain-button').getAttribute('aria-label')).toMatch(/^(Connect|Send to) Brain: /)
        expect(bar.querySelectorAll('button').length).toBe(3)
        expect([...bar.querySelectorAll('button')].map((b) => b.textContent.replace('↶', '').trim()).slice(1)).toEqual(['Undo', 'Clear'])
        expect(bar.querySelector('#block-capacity').textContent).toBe('2 blocks left')
        expect(element.querySelector('.block-canvas-wrap > #block-capacity')).toBeNull()
        // none of the IDE's other controls
        expect(element.querySelector('#project-name')).toBeNull()
        for (const word of ['Export', 'Import', 'Cheatsheet']) {
            expect(bar.textContent).not.toContain(word)
        }
        expect(element.querySelector('.canvas-corner-buttons')).toBeNull()
        expect(element.classList.contains('embed-lesson')).toBe(true)
    })

    test('44px to tap at the starting zoom', async () => {
        await mount({ chrome: 'lesson', startScale: 1.1 })
        const workspace = Blockly.getMainWorkspace()
        expect(workspace.scale).toBeCloseTo(1.1)
        expect(hitAreaOf(workspace)).toBeCloseTo(44 / 1.1)
    })

    test('a tap target is drawn around each number and dropdown, and taken away again', async () => {
        const { load } = await mount({ chrome: 'lesson', startScale: 1.1 })
        load(spinProgram)
        await Blockly.renderManagement.finishQueuedRenders()
        const workspace = Blockly.getMainWorkspace()
        const spin = workspace.getTopBlocks(false)[0]
        const rects = spin.getSvgRoot().querySelectorAll(':scope > rect.protoHitArea')
        // the motor and way dropdowns, the two numbers, the unit dropdown, the help icon
        expect(rects.length).toBeGreaterThanOrEqual(5)
        for (const rect of rects) {
            expect(Number(rect.getAttribute('height'))).toBeGreaterThan(0)
        }
    })

    test('Clear asks first, in the editor, and Undo brings the program back', async () => {
        const confirm = vi.spyOn(window, 'confirm')
        const { element, load } = await mount({ chrome: 'lesson' })
        load(spinProgram)
        const workspace = Blockly.getMainWorkspace()
        expect(workspace.getTopBlocks(false).length).toBe(1)
        const clear = [...element.querySelectorAll('tool-bar button')].find((b) => b.textContent === 'Clear')

        clear.click()
        await wait()
        let dialog = element.querySelector('dialog.clear-confirm')
        expect(dialog.textContent).toContain('Clear the whole program?')
        dialog.querySelector('.clear-confirm-no').click()
        await wait()
        expect(workspace.getTopBlocks(false).length).toBe(1)

        clear.click()
        await wait()
        dialog = element.querySelector('dialog.clear-confirm')
        dialog.querySelector('.clear-confirm-yes').click()
        await wait()
        expect(workspace.getTopBlocks(false).length).toBe(0)
        expect(confirm).not.toHaveBeenCalled()

        const undo = element.querySelector('tool-bar .undo-button')
        expect(await until(() => !undo.disabled)).toBe(true)
        undo.click()
        expect(workspace.getTopBlocks(false).length).toBe(1)
        confirm.mockRestore()
    })

    test('the flyout folds after a block is dragged out of it', async () => {
        await mount({ chrome: 'lesson' })
        const workspace = Blockly.getMainWorkspace()
        const toolbox = workspace.getToolbox()
        expect(toolbox.isFlyoutOpen()).toBe(true)
        // what a drag out of the flyout fires: the block is made, then dragged
        const block = workspace.newBlock('wait')
        const Create = Blockly.Events.get(Blockly.Events.BLOCK_CREATE)
        const Drag = Blockly.Events.get(Blockly.Events.BLOCK_DRAG)
        Blockly.Events.fire(new Create(block))
        Blockly.Events.fire(new Drag(block, true, []))
        Blockly.Events.fire(new Drag(block, false, []))
        expect(await until(() => !toolbox.isFlyoutOpen())).toBe(true)

        // a block already on the canvas, dragged, leaves the flyout alone
        toolbox.selectItemByPosition(0)
        expect(toolbox.isFlyoutOpen()).toBe(true)
        Blockly.Events.fire(new Drag(block, true, []))
        Blockly.Events.fire(new Drag(block, false, []))
        await wait(100)
        expect(toolbox.isFlyoutOpen()).toBe(true)
    })

    test('the full chrome keeps the flyout open after a drag', async () => {
        await mount({})
        const workspace = Blockly.getMainWorkspace()
        const block = workspace.newBlock('wait')
        Blockly.Events.fire(new (Blockly.Events.get(Blockly.Events.BLOCK_CREATE))(block))
        Blockly.Events.fire(new (Blockly.Events.get(Blockly.Events.BLOCK_DRAG))(block, true, []))
        Blockly.Events.fire(new (Blockly.Events.get(Blockly.Events.BLOCK_DRAG))(block, false, []))
        await wait(100)
        expect(workspace.getToolbox().isFlyoutOpen()).toBe(true)
    })

    test('fit puts a loaded program in view; an empty one is left alone', async () => {
        const { load, fit } = await mount({ chrome: 'lesson', startScale: 1.1, fitOnLoad: true })
        expect(fit()).toBe(false)
        load(spinProgram)
        await Blockly.renderManagement.finishQueuedRenders()
        expect(fit()).toBe(true)
    })
})

describe('the Devices pop-up', () => {
    const openDevices = async (options) => {
        const { element, load } = await mount(options)
        load(spinProgram)
        await wait(10)
        element.querySelector('button.devices-button').click()
        await wait()
        return element.querySelector('dialog.devices-dialog')
    }

    test('lesson: only the kinds the toolbox offers, one sentence, and a Done button', async () => {
        const dialog = await openDevices({ chrome: 'lesson' })
        const rows = [...dialog.querySelectorAll('.devices-row-name')].map((row) => row.textContent)
        expect(rows).toEqual(['drive motors'])
        expect(dialog.querySelector('.toolbox-devices-empty').textContent).toBe(
            'Devices are set up at the start of your program, so your blocks can use them by name.',
        )
        const done = dialog.querySelector('button.devices-done')
        expect(done.textContent).toBe('Done')
        done.click()
        await wait()
        expect(dialog.isConnected).toBe(false)
    })

    test('a typed name is kept when Done is pressed straight from the field', async () => {
        const dialog = await openDevices({ chrome: 'lesson' })
        const name = dialog.querySelector('.toolbox-device-head input')
        name.focus()
        name.value = 'spinner'
        name.dispatchEvent(new Event('input'))
        dialog.querySelector('button.devices-done').click()
        await wait()
        const workspace = Blockly.getMainWorkspace()
        const spin = workspace.getTopBlocks(false)[0]
        expect(spin.getFieldValue('name')).toBe('spinner')
    })

    test('lesson: the remove x is in the corner and asks first', async () => {
        const dialog = await openDevices({ chrome: 'lesson' })
        const card = dialog.querySelector('.toolbox-device')
        const remove = card.querySelector(':scope > .toolbox-device-remove.in-corner')
        expect(remove).not.toBeNull()
        remove.click()
        expect(card.querySelector('.toolbox-device-ask').textContent).toContain('Remove fan?')
        card.querySelector('.toolbox-device-keep').click()
        expect(dialog.querySelectorAll('.toolbox-device').length).toBe(1)
        remove.click()
        card.querySelector('.toolbox-device-confirm').click()
        await wait()
        expect(dialog.querySelectorAll('.toolbox-device').length).toBe(0)
    })

    test('full: the x at the end of the card removes at once, and there is no Done', async () => {
        const dialog = await openDevices({})
        expect(dialog.querySelector('button.devices-done')).toBeNull()
        const remove = dialog.querySelector('.toolbox-device-fields > .toolbox-device-remove')
        remove.click()
        await wait()
        expect(dialog.querySelectorAll('.toolbox-device').length).toBe(0)
    })
})

describe('the free part of the canvas', () => {
    const free = { left: 0, top: 0, right: 600, bottom: 500 }
    test('a pill along the top cuts the top', () => {
        expect(cutAround(free, { left: 200, right: 400, top: 10, bottom: 40 })).toEqual({ ...free, top: 40 })
    })
    test('a tab on the right edge cuts the right', () => {
        expect(cutAround(free, { left: 560, right: 600, top: 20, bottom: 140 })).toEqual({ ...free, right: 560 })
    })
    test('something outside changes nothing', () => {
        expect(cutAround(free, { left: 700, right: 800, top: 0, bottom: 10 })).toBe(free)
    })
})

describe('simplified: the simplified menu for one editor', () => {
    test('the root has the class; the lesson toolbar stays; no toolbox; the categories down the left', async () => {
        const { element } = await mount({ chrome: 'lesson', simplified: true })
        expect(element.classList.contains('simplified')).toBe(true)
        // (the page's body is left alone: only this editor has the menu)
        expect(document.body.classList.contains('simplified')).toBe(false)
        const items = [...element.querySelectorAll('tool-bar > *')]
        expect(items.length).toBeGreaterThan(0)
        expect(items.every((item) => item.classList.contains('keep-simplified'))).toBe(true)
        expect(Blockly.getMainWorkspace().getToolbox().HtmlDiv.style.display).toBe('none')
        const names = [...element.querySelectorAll('.canvas-categories .canvas-category')].map((button) => button.dataset.tab)
        expect(names).toEqual(expect.arrayContaining(['Motor', 'Time']))
    })

    test('off unless asked, and never for a viewer', async () => {
        const { element } = await mount({ chrome: 'lesson' })
        expect(element.classList.contains('simplified')).toBe(false)
        expect(Blockly.getMainWorkspace().getToolbox().HtmlDiv.style.display).not.toBe('none')
        editor.destroy()
        const viewer = await mount({ view: true, simplified: true })
        expect(viewer.element.classList.contains('simplified')).toBe(false)
    })
})
