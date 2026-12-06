/*
 * "Send to Brain": writing the program straight onto the robot's brain,
 * which shows up on the computer as a USB drive.
 *
 * The drive is picked once in a system folder dialog and remembered. From
 * then on the editor can tell whether that drive is plugged in and write
 * files to it. Two providers do this behind one interface:
 *
 *   - In a browser, the File System Access API (Chrome and Edge): a handle
 *     to the picked folder, kept in IndexedDB (the only storage that can
 *     hold one). Other browsers get nothing, and the button says so.
 *   - In the app, the BrainFolder plugin (android/.../BrainFolderPlugin.java):
 *     the system picker, a persistable permission, and writes through the
 *     platform. The handle is the folder's URI.
 *
 * A brain's drive is named PROTO_BRAIN_V and its version (PROTO_BRAIN_V0305),
 * PROTOBRAIN, or, on a brain whose drive was made by stock CircuitPython,
 * CIRCUITPY. The name of the picked folder is all either provider can see
 * of it, so it is what tells a brain from any other folder (isBrainName,
 * notABrain). In
 * a lesson and in the app only a brain is taken: another folder is refused
 * as it is picked, and one remembered from before is forgotten (`brainOnly`
 * in connectBrain and watchBrain).
 */

import { Capacitor, registerPlugin } from '@capacitor/core'

/** The states {@link watchBrain} reports. */
export const BrainState = Object.freeze({
    /** Nothing here can write to a folder; the button explains when clicked. */
    UNSUPPORTED: 'unsupported',
    /** No drive has been picked yet; offer to connect one. */
    NONE: 'none',
    /** The remembered drive is plugged in (or will ask before reading). */
    READY: 'ready',
    /** The remembered drive is not plugged in right now. */
    MISSING: 'missing',
})

/**
 * A promise that settles with `fallback` if `promise` has not settled in
 * time, so a drive that stops answering cannot stall the button.
 * @param {Promise} promise
 * @param {number} ms
 * @param {*} fallback
 * @returns {Promise}
 */
const withinTime = (promise, ms, fallback) =>
    Promise.race([
        promise,
        new Promise((resolve) => setTimeout(() => resolve(fallback), ms)),
    ])

/** Milliseconds a check of the drive may take before it counts as present. */
const CHECK_MS = 2000

/**
 * Makes an error with the name the button's messages are keyed on.
 * @param {string} name 'AbortError', 'NotFoundError', 'NotAllowedError', or
 *     'NotBrainError'.
 * @param {string} message What went wrong.
 * @returns {Error} The error.
 */
const namedError = (name, message) => {
    const error = new Error(message)
    error.name = name
    return error
}

// ---- which folder is a brain --------------------------------------------------

/**
 * How a brain's drive is named: PROTO_BRAIN, then its version. Only the
 * start is checked, so a new version number, or the " 1" a computer adds
 * to a second drive of the same name, is still a brain. PROTO's build of
 * CircuitPython labels the drive PROTOBRAIN (a drive's label holds 11
 * letters at most). CIRCUITPY is the label stock CircuitPython gives it,
 * and the label is only written when the drive is first made, so a brain
 * set up with the stock build keeps it: such a brain must not be refused.
 */
const BRAIN_NAME = /^(PROTO[ _-]?BRAIN|CIRCUITPY)/i

/**
 * A name that says nothing about the folder: none at all, only the root
 * of a drive (a browser on Windows can name a drive picked at its root by
 * its path, a lone backslash, and not by its label), or only a drive's
 * serial number (1A2B-3C4D, which Android's storage provider gives for the
 * root of a USB drive in place of its label).
 */
const NO_NAME = /^(([a-z]:)?[\\/]*|[0-9a-f]{4}-[0-9a-f]{4})$/i

/**
 * @param {{name?: string}|null} handle A folder, as a handle.
 * @returns {string} The folder's name, or '' when it has none that says
 *     anything.
 */
export const brainName = (handle) => {
    const name = typeof handle?.name === 'string' ? handle.name.trim() : ''
    return NO_NAME.test(name) ? '' : name
}

/**
 * @param {string} name A folder's or a drive's name.
 * @returns {boolean} Whether it is the name of a brain's drive.
 */
export const isBrainName = (name) =>
    typeof name === 'string' && BRAIN_NAME.test(name.trim())

/**
 * Whether a picked folder is plainly something other than a brain: it has a
 * name, and the name is not a brain's. A folder whose name cannot be read
 * is not called that, since nothing says it is not the brain.
 * @param {{name?: string}|null} handle The folder, as a handle.
 * @returns {boolean}
 */
export const notABrain = (handle) => {
    const name = brainName(handle)
    return name !== '' && !BRAIN_NAME.test(name)
}

/**
 * The error a pick is refused with when only a brain will do.
 * @param {{name?: string}} handle The folder that was picked.
 * @returns {Error} A 'NotBrainError'; `picked` is the folder's name.
 */
const notBrainError = (handle) => {
    const error = namedError('NotBrainError', 'That folder is not a brain.')
    error.picked = brainName(handle)
    return error
}

// ---- the browser: the File System Access API --------------------------------

const DB_NAME = 'proto-brain'
const STORE = 'handles'
const KEY = 'brain'

const openDb = () =>
    new Promise((resolve, reject) => {
        const request = indexedDB.open(DB_NAME, 1)
        request.onupgradeneeded = () => request.result.createObjectStore(STORE)
        request.onsuccess = () => resolve(request.result)
        request.onerror = () => reject(request.error)
    })

/**
 * Runs one request against the handle store.
 * @param {'readonly'|'readwrite'} mode The transaction mode.
 * @param {(store: IDBObjectStore) => IDBRequest} action The request to make.
 * @returns {Promise<*>} The request's result.
 */
const withStore = async (mode, action) => {
    const db = await openDb()
    return new Promise((resolve, reject) => {
        const request = action(db.transaction(STORE, mode).objectStore(STORE))
        request.onsuccess = () => resolve(request.result)
        request.onerror = () => reject(request.error)
    })
}

/**
 * Makes sure the page may write to the drive, asking if needed (the
 * browser forgets the grant between visits). Must run from a click when
 * it has to ask.
 * @param {FileSystemDirectoryHandle} handle The drive.
 * @returns {Promise<boolean>} Whether writing is allowed.
 */
const ensureWritable = async (handle) => {
    const options = { mode: 'readwrite' }
    if ((await handle.queryPermission(options)) === 'granted') {
        return true
    }
    return (await handle.requestPermission(options)) === 'granted'
}

const browserProvider = {
    supported: () =>
        typeof window.showDirectoryPicker === 'function' &&
        typeof indexedDB !== 'undefined',

    remembered: async () => {
        try {
            return (
                (await withinTime(
                    withStore('readonly', (store) => store.get(KEY)),
                    CHECK_MS,
                    null,
                )) ?? null
            )
        } catch {
            return null
        }
    },

    /** Must run from a click. Throws AbortError when the dialog is cancelled. */
    connect: async ({ brainOnly = false } = {}) => {
        const handle = await window.showDirectoryPicker({
            id: 'proto-brain',
            mode: 'readwrite',
        })
        // refused before it is remembered, so a drive remembered before stays
        if (brainOnly && notABrain(handle)) {
            throw notBrainError(handle)
        }
        await withStore('readwrite', (store) => store.put(handle, KEY))
        return handle
    },

    forget: () => withStore('readwrite', (store) => store.delete(KEY)),

    /**
     * Whether the drive is plugged in: listing it fails once it is gone.
     * Without a grant it cannot be read, so it counts as present and the
     * click will find out.
     */
    reachable: async (handle) => {
        try {
            const permission = await handle.queryPermission({
                mode: 'readwrite',
            })
            if (permission === 'denied') {
                return false
            }
            if (permission === 'prompt') {
                return true
            }
            // a drive that hangs when listed (one needing repair, say)
            // counts as present: the click will find out
            await withinTime(handle.entries().next(), CHECK_MS, null)
            return true
        } catch {
            return false
        }
    },

    send: async (handle, files) => {
        if (!(await ensureWritable(handle))) {
            throw namedError(
                'NotAllowedError',
                'Writing to the brain was not allowed.',
            )
        }
        for (const file of files) {
            const fileHandle = await handle.getFileHandle(file.name, {
                create: true,
            })
            const writable = await fileHandle.createWritable()
            await writable.write(file.text)
            await writable.close()
        }
    },
}

// ---- the app: the BrainFolder plugin ------------------------------------------

const BrainFolder = registerPlugin('BrainFolder')

/**
 * Runs a plugin call, turning its rejection into an error with the name
 * the plugin sent as the code.
 * @param {Promise<*>} call The plugin call.
 * @returns {Promise<*>} Its result.
 */
const fromPlugin = async (call) => {
    try {
        return await call
    } catch (error) {
        throw namedError(
            error?.code ?? 'Error',
            error?.message ?? String(error),
        )
    }
}

/**
 * @param {{uri?: string, name?: string, reachable?: boolean}} folder What
 *     the plugin reports.
 * @returns {{uri: string, name: string}|null} The handle, or null for none.
 */
const nativeHandle = (folder) =>
    folder?.uri ? { uri: folder.uri, name: folder.name ?? '' } : null

const nativeProvider = {
    /** The plugin is registered by the app's own code on each platform. */
    supported: () => Capacitor.isPluginAvailable('BrainFolder'),

    remembered: async () =>
        nativeHandle(await fromPlugin(BrainFolder.remembered())),

    connect: async ({ brainOnly = false } = {}) => {
        const handle = nativeHandle(await fromPlugin(BrainFolder.pick()))
        // the plugin remembers a folder as it is picked (in place of the
        // one before), so a folder that is refused is forgotten again
        if (brainOnly && notABrain(handle)) {
            await fromPlugin(BrainFolder.forget())
            throw notBrainError(handle)
        }
        return handle
    },

    forget: () => fromPlugin(BrainFolder.forget()),

    reachable: async () => {
        const folder = await fromPlugin(BrainFolder.remembered())
        return Boolean(folder?.reachable)
    },

    send: (handle, files) => fromPlugin(BrainFolder.write({ files })),
}

/** Whichever of the two this page runs on. */
const provider = Capacitor.isNativePlatform() ? nativeProvider : browserProvider

// ---- the interface the button uses -------------------------------------------

/** @returns {boolean} Whether this page can pick and write to a folder. */
export const brainSupported = () => provider.supported()

/** @returns {Promise<object|null>} The remembered drive, as a handle. */
export const rememberedBrain = () => provider.remembered()

/**
 * Asks the learner to pick the brain's drive, and remembers it.
 * Must run from a click. Throws AbortError when the dialog is cancelled.
 * @param {object} [options]
 * @param {boolean} [options.brainOnly=false] Take only a brain's drive: any
 *     other folder is not remembered, and the pick throws NotBrainError
 *     with the folder's name in `picked`. In a browser the drive remembered
 *     before stays; in the app the plugin has already let go of it, so
 *     none is remembered after a refused pick.
 * @returns {Promise<object>} The picked drive, as a handle.
 */
export const connectBrain = (options) => provider.connect(options)

/**
 * What the editor runs on, as the pop-ups name it: 'iPad' or 'iPhone' in
 * the iOS app, 'tablet' or 'phone' in the Android app, 'computer' in a
 * browser.
 * @returns {'iPad'|'iPhone'|'tablet'|'phone'|'computer'}
 */
export const brainDevice = () => {
    if (!Capacitor.isNativePlatform()) {
        return 'computer'
    }
    const agent = globalThis.navigator?.userAgent ?? ''
    if (Capacitor.getPlatform() === 'ios') {
        return /iPhone|iPod/.test(agent) ? 'iPhone' : 'iPad'
    }
    return /Mobile/.test(agent) ? 'phone' : 'tablet'
}

/** Forgets the remembered drive. */
export const forgetBrain = () => provider.forget()

/**
 * Writes files onto the brain, replacing any with the same names.
 * @param {object} handle The drive.
 * @param {{name: string, text: string}[]} files The files to write.
 * @throws {Error} With name 'NotAllowedError' when writing was refused,
 *     or 'NotFoundError' when the drive is gone.
 */
export const sendToBrain = (handle, files) => provider.send(handle, files)

/**
 * Keeps watch on the brain: reports its state now and whenever it changes
 * (checked every few seconds, since a plugged-in drive raises no event).
 * @param {(state: string, handle: object|null) => void} onState Receives a
 *     {@link BrainState} and the drive, if any.
 * @param {object} [options]
 * @param {boolean} [options.brainOnly=false] Forget a remembered folder
 *     that is not a brain (one picked before picks were checked), so the
 *     state is NONE and the learner is asked for the brain again.
 * @param {number} [options.interval=3000] Milliseconds between checks.
 * @returns {{refresh: () => void, stop: () => void}} `refresh` re-reads the
 *     remembered drive (after connecting or forgetting one); `stop` ends
 *     the watch.
 */
export const watchBrain = (
    onState,
    { brainOnly = false, interval = 3000 } = {},
) => {
    let handle
    let lastState = null
    let checking = false
    const report = (state, current) => {
        if (state !== lastState) {
            lastState = state
            onState(state, current)
        }
    }
    const check = async () => {
        if (checking) {
            return
        }
        checking = true
        try {
            if (!provider.supported()) {
                report(BrainState.UNSUPPORTED, null)
                return
            }
            if (handle === undefined) {
                let remembered = await provider.remembered()
                if (brainOnly && remembered && notABrain(remembered)) {
                    await provider.forget()
                    remembered = null
                }
                handle = remembered
            }
            // the drive this check is about: a refresh during it must not
            // turn the report into one with no drive
            const current = handle
            if (!current) {
                report(BrainState.NONE, null)
                return
            }
            report(
                (await provider.reachable(current))
                    ? BrainState.READY
                    : BrainState.MISSING,
                current,
            )
        } catch (error) {
            // a provider that cannot even be asked (a plugin that is not
            // there, a store that cannot be opened) counts as unsupported,
            // so the button still appears and explains
            console.warn('Send to Brain is unavailable:', error)
            report(BrainState.UNSUPPORTED, null)
        } finally {
            checking = false
        }
    }
    check()
    const timer = setInterval(check, interval)
    return {
        refresh: () => {
            handle = undefined
            check()
        },
        stop: () => clearInterval(timer),
    }
}
