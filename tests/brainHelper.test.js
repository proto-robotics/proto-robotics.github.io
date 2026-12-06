/*
 * Which folder is a brain (brainHelper.js). A brain's drive is named
 * PROTO_BRAIN_V and its version, and the name is all the editor can see of
 * a picked folder, in a browser (the folder handle's name) and in the app
 * (the name the BrainFolder plugin reports). With `brainOnly`, as in a
 * lesson and in the app, a folder that is not a brain is refused as it is
 * picked and one remembered from before is forgotten. Both providers are
 * run here against stand-ins: a folder picker and a handle store for the
 * browser, a plugin for the app.
 */
import { afterEach, describe, expect, test, vi } from 'vitest'

/** Loads brainHelper.js as it runs in a browser, or in the app with a stand-in plugin. */
const load = async ({ native = false, platform = 'web', plugin = {} } = {}) => {
    vi.resetModules()
    vi.doMock('@capacitor/core', () => ({
        Capacitor: {
            isNativePlatform: () => native,
            getPlatform: () => platform,
            isPluginAvailable: () => true,
        },
        registerPlugin: () => plugin,
    }))
    return import('../src/helpers/brainHelper')
}

/** A stand-in for IndexedDB that keeps what the helper puts in it. */
const fakeStore = () => {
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
    return kept
}

/** A folder as the browser's picker hands it over. */
const folder = (name) => ({
    name,
    queryPermission: async () => 'granted',
    entries: () => ({ next: async () => ({ done: true }) }),
})

/** The first state a watch reports, and the drive with it. */
const firstState = (helper, options) =>
    new Promise((resolve) => {
        const watch = helper.watchBrain((state, handle) => {
            watch?.stop()
            resolve({ state, handle })
        }, options)
    })

afterEach(() => {
    vi.unstubAllGlobals()
    delete window.showDirectoryPicker
    localStorage.clear()
})

describe('the name of a brain', () => {
    test.each([
        ['PROTO_BRAIN_V0305', true],
        ['PROTO_BRAIN_V0412', true],
        // a version of any length, a drive with no version, the second of two drives on a computer
        ['PROTO_BRAIN_V10020', true],
        ['PROTO_BRAIN', true],
        ['PROTO_BRAIN_V0305 1', true],
        ['proto_brain_v0305', true],
        ['PROTO BRAIN', true],
        // the label PROTO's build of CircuitPython gives the drive, and the one stock CircuitPython gives it
        ['PROTOBRAIN', true],
        ['CIRCUITPY', true],
        ['CIRCUITPY 1', true],
        ['Documents', false],
        ['On My iPad', false],
        // any label that starts with PROTO, as the pop-ups say
        ['PROTO', true],
        ['PROTO_V35', true],
        ['MY_PROTO_BRAIN', false],
        ['PROTEIN', false],
        ['MY_CIRCUITPY', false],
        ['', false],
        [undefined, false],
    ])('%s: %s', async (name, is) => {
        const { isBrainName } = await load()
        expect(isBrainName(name)).toBe(is)
    })

    test('the words the pop-ups say are made from the list of names the check takes', async () => {
        const { BRAIN_NAMES, brainNameWords, isBrainName, notABrain } = await load()
        expect(brainNameWords()).toBe('Its name is CIRCUITPY, or starts with PROTO.')
        expect(BRAIN_NAMES.map((brain) => brain.name)).toEqual(['CIRCUITPY', 'PROTO'])
        for (const { name, whole } of BRAIN_NAMES) {
            // every name on the list is said, and is taken, alone and as the start of a longer one
            expect(brainNameWords()).toContain(`${whole ? 'is' : 'starts with'} ${name}`)
            expect(isBrainName(name)).toBe(true)
            expect(notABrain({ name: `${name}BRAIN` })).toBe(false)
        }
        // and no one label is given as the brain's
        expect(brainNameWords()).not.toContain('PROTO_BRAIN')
    })

    test('a folder with another name is not a brain; one with no name to go by is not refused', async () => {
        const { notABrain, brainName } = await load()
        expect(notABrain({ name: 'Documents' })).toBe(true)
        expect(notABrain({ name: 'PROTO_BRAIN_V0305' })).toBe(false)
        // no name, the root of a drive, or only a drive's serial number (as
        // Android names the root of a USB drive) says nothing either way
        for (const name of [
            '',
            '\\',
            '/',
            'E:',
            'E:\\',
            '1A2B-3C4D',
            // what iPadOS gave for a real brain's drive, 2026-12-06
            '67928729-3C97-3B69-9911-93F9561E47A7',
            '67928729-3c97-3b69-9911-93f9561e47a7',
            undefined,
        ]) {
            expect(notABrain({ name })).toBe(false)
            expect(brainName({ name })).toBe('')
        }
        expect(notABrain(null)).toBe(false)
        expect(brainName({ name: ' PROTO_BRAIN_V0305 ' })).toBe('PROTO_BRAIN_V0305')
    })
})

describe('in a browser', () => {
    test('a folder that is not a brain is refused at the pick and not remembered', async () => {
        const kept = fakeStore()
        const helper = await load()
        window.showDirectoryPicker = async () => folder('Downloads')
        const error = await helper.connectBrain({ brainOnly: true }).catch((thrown) => thrown)
        expect(error.name).toBe('NotBrainError')
        expect(error.picked).toBe('Downloads')
        expect(kept.size).toBe(0)
    })

    test('a refused pick leaves the brain remembered before', async () => {
        const kept = fakeStore()
        const before = folder('PROTO_BRAIN_V0305')
        kept.set('brain', before)
        const helper = await load()
        window.showDirectoryPicker = async () => folder('Downloads')
        await expect(helper.connectBrain({ brainOnly: true })).rejects.toThrow()
        expect(await helper.rememberedBrain()).toBe(before)
    })

    test('a brain is taken and remembered, whatever its version', async () => {
        const kept = fakeStore()
        const helper = await load()
        const drive = folder('PROTO_BRAIN_V0412')
        window.showDirectoryPicker = async () => drive
        expect(await helper.connectBrain({ brainOnly: true })).toBe(drive)
        expect(kept.get('brain')).toBe(drive)
    })

    test('a drive whose name cannot be read is taken', async () => {
        const kept = fakeStore()
        const helper = await load()
        const drive = folder('\\')
        window.showDirectoryPicker = async () => drive
        expect(await helper.connectBrain({ brainOnly: true })).toBe(drive)
        expect(kept.get('brain')).toBe(drive)
    })

    test('without brainOnly any folder is taken, as in the full IDE on a computer', async () => {
        const kept = fakeStore()
        const helper = await load()
        const downloads = folder('Downloads')
        window.showDirectoryPicker = async () => downloads
        expect(await helper.connectBrain()).toBe(downloads)
        expect(kept.get('brain')).toBe(downloads)
    })

    test('a remembered folder that is not a brain is forgotten, so the brain is asked for again', async () => {
        const kept = fakeStore()
        kept.set('brain', folder('Downloads'))
        const helper = await load()
        window.showDirectoryPicker = async () => folder('x')
        expect(await firstState(helper, { brainOnly: true })).toEqual({ state: 'none', handle: null })
        expect(kept.size).toBe(0)
    })

    test('a refused folder taken anyway is the brain: remembered, kept when the editor opens again, until another folder is picked', async () => {
        const kept = fakeStore()
        const helper = await load()
        const documents = folder('Documents')
        window.showDirectoryPicker = async () => documents
        // the default stands: it is refused first, and nothing is remembered
        const error = await helper.connectBrain({ brainOnly: true }).catch((thrown) => thrown)
        expect(error.name).toBe('NotBrainError')
        expect(kept.size).toBe(0)
        expect(await helper.takeRefusedFolder()).toBe(documents)
        expect(kept.get('brain')).toBe(documents)
        expect(helper.notABrain(documents)).toBe(false)

        // the editor opens again (the page was loaded again)
        const again = await load()
        expect(await firstState(again, { brainOnly: true })).toEqual({ state: 'ready', handle: documents })
        expect(kept.get('brain')).toBe(documents)
        // another folder is still refused
        window.showDirectoryPicker = async () => folder('Downloads')
        await expect(again.connectBrain({ brainOnly: true })).rejects.toThrow()
        expect(kept.get('brain')).toBe(documents)

        // choosing again: a brain is picked, and Documents is a folder like any other once more
        const drive = folder('PROTOBRAIN')
        window.showDirectoryPicker = async () => drive
        expect(await again.connectBrain({ brainOnly: true })).toBe(drive)
        expect(again.notABrain(documents)).toBe(true)
        window.showDirectoryPicker = async () => documents
        await expect(again.connectBrain({ brainOnly: true })).rejects.toThrow()
        expect(kept.get('brain')).toBe(drive)
        // and one left behind in the store is forgotten at the next open
        kept.set('brain', documents)
        const later = await load()
        expect((await firstState(later, { brainOnly: true })).state).toBe('none')
        expect(kept.size).toBe(0)
    })

    test('a refused folder that is let go of cannot be taken', async () => {
        fakeStore()
        const helper = await load()
        window.showDirectoryPicker = async () => folder('Documents')
        await expect(helper.connectBrain({ brainOnly: true })).rejects.toThrow()
        await helper.dropRefusedFolder()
        await expect(helper.takeRefusedFolder()).rejects.toThrow('No folder was refused.')
    })

    test('a remembered brain is kept', async () => {
        const kept = fakeStore()
        const drive = folder('PROTO_BRAIN_V0305')
        kept.set('brain', drive)
        const helper = await load()
        window.showDirectoryPicker = async () => folder('x')
        expect(await firstState(helper, { brainOnly: true })).toEqual({ state: 'ready', handle: drive })
    })

    test('without brainOnly a remembered folder is kept', async () => {
        const kept = fakeStore()
        const downloads = folder('Downloads')
        kept.set('brain', downloads)
        const helper = await load()
        window.showDirectoryPicker = async () => folder('x')
        expect(await firstState(helper)).toEqual({ state: 'ready', handle: downloads })
        expect(kept.size).toBe(1)
    })

    test('the device is a computer', async () => {
        expect((await load()).brainDevice()).toBe('computer')
    })
})

describe('in the app', () => {
    /** The plugin, with a folder to hand over at the pick and one it remembers. */
    const plugin = ({ picked, remembered = {} } = {}) => ({
        pick: vi.fn(async () => picked),
        remembered: vi.fn(async () => remembered),
        forget: vi.fn(async () => {}),
        write: vi.fn(async () => {}),
    })
    const documents = { uri: 'file:///private/var/mobile/Documents/', name: 'Documents', reachable: true }
    const drive = { uri: 'file:///private/var/mobile/LiveFiles/PROTO_BRAIN_V0305/', name: 'PROTO_BRAIN_V0305', reachable: true }

    test('a folder that is not a brain is refused at the pick, and the plugin is told to forget it once it is let go of', async () => {
        const app = plugin({ picked: documents })
        const helper = await load({ native: true, platform: 'ios', plugin: app })
        const error = await helper.connectBrain({ brainOnly: true }).catch((thrown) => thrown)
        expect(error.name).toBe('NotBrainError')
        expect(error.picked).toBe('Documents')
        // the plugin keeps it while the pop-up offers to take it anyway
        expect(app.forget).not.toHaveBeenCalled()
        await helper.dropRefusedFolder()
        expect(app.forget).toHaveBeenCalledTimes(1)
        // and there is nothing left to take
        await expect(helper.takeRefusedFolder()).rejects.toThrow('No folder was refused.')
    })

    test('a refused folder is forgotten before the next pick, and by the watch if the app was closed on it', async () => {
        const app = plugin({ picked: documents, remembered: documents })
        const helper = await load({ native: true, platform: 'ios', plugin: app })
        await expect(helper.connectBrain({ brainOnly: true })).rejects.toThrow()
        await expect(helper.connectBrain({ brainOnly: true })).rejects.toThrow()
        expect(app.forget).toHaveBeenCalledTimes(1)
        // the app opens again with the refused folder still in the plugin
        const again = await load({ native: true, platform: 'ios', plugin: app })
        expect((await firstState(again, { brainOnly: true })).state).toBe('none')
        expect(app.forget).toHaveBeenCalledTimes(2)
    })

    test('a refused folder taken anyway is the brain: kept when the editor opens again, until another folder is picked', async () => {
        const app = plugin({ picked: documents, remembered: documents })
        const helper = await load({ native: true, platform: 'ios', plugin: app })
        await expect(helper.connectBrain({ brainOnly: true })).rejects.toThrow()
        expect(await helper.takeRefusedFolder()).toEqual({ uri: documents.uri, name: 'Documents' })
        expect(helper.notABrain({ name: 'Documents' })).toBe(false)
        await helper.dropRefusedFolder()
        expect(app.forget).not.toHaveBeenCalled()

        // the editor opens again (the app was closed in between)
        const again = await load({ native: true, platform: 'ios', plugin: app })
        expect(await firstState(again, { brainOnly: true })).toEqual({
            state: 'ready',
            handle: { uri: documents.uri, name: 'Documents' },
        })
        expect(app.forget).not.toHaveBeenCalled()

        // choosing again: a brain is picked, and Documents is a folder like any other once more
        app.pick.mockResolvedValueOnce(drive)
        expect((await again.connectBrain({ brainOnly: true })).name).toBe('PROTO_BRAIN_V0305')
        expect(again.notABrain({ name: 'Documents' })).toBe(true)
        const error = await again.connectBrain({ brainOnly: true }).catch((thrown) => thrown)
        expect(error.name).toBe('NotBrainError')
    })

    test('a brain is taken', async () => {
        const app = plugin({ picked: drive })
        const helper = await load({ native: true, platform: 'ios', plugin: app })
        expect(await helper.connectBrain({ brainOnly: true })).toEqual({ uri: drive.uri, name: 'PROTO_BRAIN_V0305' })
        expect(app.forget).not.toHaveBeenCalled()
    })

    test('a brain whose drive stock CircuitPython named is taken, and kept', async () => {
        const stock = { uri: 'file:///private/var/mobile/LiveFiles/CIRCUITPY/', name: 'CIRCUITPY', reachable: true }
        const app = plugin({ picked: stock, remembered: stock })
        const helper = await load({ native: true, platform: 'ios', plugin: app })
        expect(await helper.connectBrain({ brainOnly: true })).toEqual({ uri: stock.uri, name: 'CIRCUITPY' })
        expect((await firstState(helper, { brainOnly: true })).state).toBe('ready')
        expect(app.forget).not.toHaveBeenCalled()
    })

    test('a closed picker is still a closed picker', async () => {
        const app = plugin()
        app.pick = vi.fn(async () => {
            throw { code: 'AbortError', message: 'The folder picker was closed.' }
        })
        const helper = await load({ native: true, platform: 'ios', plugin: app })
        const error = await helper.connectBrain({ brainOnly: true }).catch((thrown) => thrown)
        expect(error.name).toBe('AbortError')
        expect(app.forget).not.toHaveBeenCalled()
    })

    test('a remembered folder that is not a brain is forgotten, so the brain is asked for again', async () => {
        const app = plugin({ remembered: documents })
        const helper = await load({ native: true, platform: 'ios', plugin: app })
        expect(await firstState(helper, { brainOnly: true })).toEqual({ state: 'none', handle: null })
        expect(app.forget).toHaveBeenCalledTimes(1)
    })

    test('a remembered brain is kept', async () => {
        const app = plugin({ remembered: drive })
        const helper = await load({ native: true, platform: 'ios', plugin: app })
        expect(await firstState(helper, { brainOnly: true })).toEqual({
            state: 'ready',
            handle: { uri: drive.uri, name: 'PROTO_BRAIN_V0305' },
        })
        expect(app.forget).not.toHaveBeenCalled()
    })

    test('the device is named for the pop-ups', async () => {
        expect((await load({ native: true, platform: 'ios' })).brainDevice()).toBe('iPad')
        expect((await load({ native: true, platform: 'android' })).brainDevice()).toBe('tablet')
        vi.stubGlobal('navigator', { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X)' })
        expect((await load({ native: true, platform: 'ios' })).brainDevice()).toBe('iPhone')
        vi.stubGlobal('navigator', { userAgent: 'Mozilla/5.0 (Linux; Android 15) Chrome/140 Mobile Safari/537.36' })
        expect((await load({ native: true, platform: 'android' })).brainDevice()).toBe('phone')
    })
})
