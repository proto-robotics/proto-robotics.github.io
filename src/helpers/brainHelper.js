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
 * A brain's drive carries the label the build of CircuitPython that made it
 * gave it: CIRCUITPY, or one that starts with PROTO (BRAIN_NAMES, the one
 * place the names are listed). The name of the picked folder is all either
 * provider can see of it, so it is what tells a brain from any other folder
 * (isBrainName, notABrain). In a lesson and in the app only a brain is
 * taken: another folder is refused as it is picked, and one remembered from
 * before is forgotten (`brainOnly` in connectBrain and watchBrain). A brain
 * under a name nobody expected must still get through, so a refused folder
 * can be taken anyway (takeRefusedFolder, for an adult): it then counts as
 * the brain on this device until another folder is chosen.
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
 * The names a brain's drive goes by, and the one place they are listed: the
 * check (isBrainName) and the words of the pop-ups (brainNameWords) are both
 * made from this list, so they cannot say different things. The label is
 * written when the drive is first made, by whichever build of CircuitPython
 * made it: CIRCUITPY by the stock build, one that starts with PROTO
 * (PROTOBRAIN, PROTO_BRAIN_V0305) by PROTO's. A `whole` name is said as the
 * name itself, the others as how the name starts. Either way only the start
 * is checked, in any case, so the " 1" a computer adds to a second drive of
 * the same name is still a brain.
 */
export const BRAIN_NAMES = Object.freeze([
    Object.freeze({ name: 'CIRCUITPY', whole: true }),
    Object.freeze({ name: 'PROTO', whole: false }),
])

/**
 * @returns {string} How to know the brain in a list of places, in one
 *     sentence: "Its name is CIRCUITPY, or starts with PROTO."
 */
export const brainNameWords = () =>
    'Its name ' +
    BRAIN_NAMES.map(
        ({ name, whole }) => `${whole ? 'is' : 'starts with'} ${name}`,
    ).join(', or ') +
    '.'

/**
 * Where the name of a folder that was taken anyway is kept (localStorage,
 * in a browser and in the apps alike), so it is still the brain the next
 * time the editor opens.
 */
const ANYWAY_KEY = 'proto-brain-anyway'

/** That name as last read or set; undefined until it is first asked for. */
let anyway

/**
 * @returns {string} The name of the folder that was taken anyway on this
 *     device, or '' for none.
 */
const takenAnyway = () => {
    if (anyway === undefined) {
        try {
            anyway = globalThis.localStorage?.getItem(ANYWAY_KEY) ?? ''
        } catch {
            anyway = ''
        }
    }
    return anyway
}

/**
 * Keeps, or with '' lets go of, the name of the folder taken anyway. Where
 * nothing can be stored it holds until the page is closed.
 * @param {string} name The folder's name.
 */
const setTakenAnyway = (name) => {
    anyway = name
    try {
        if (name) {
            globalThis.localStorage?.setItem(ANYWAY_KEY, name)
        } else {
            globalThis.localStorage?.removeItem(ANYWAY_KEY)
        }
    } catch {
        // kept for this visit only
    }
}

/**
 * A name that says nothing about the folder: none at all, only the root
 * of a drive (a browser on Windows can name a drive picked at its root by
 * its path, a lone backslash, and not by its label), or only a drive's
 * serial number (1A2B-3C4D, which Android's storage provider gives for the
 * root of a USB drive in place of its label), or only a volume's id
 * (67928729-3C97-3B69-9911-93F9561E47A7, which iPadOS gives for the root of
 * a USB drive: seen with a real brain on 2026-12-06. The iPad app's plugin
 * asks the volume for its label, so this is only what is left when it
 * cannot).
 */
const NO_NAME =
    /^(([a-z]:)?[\\/]*|[0-9a-f]{4}-[0-9a-f]{4}|[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12})$/i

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
export const isBrainName = (name) => {
    if (typeof name !== 'string') {
        return false
    }
    const upper = name.trim().toUpperCase()
    return BRAIN_NAMES.some((brain) => upper.startsWith(brain.name))
}

/**
 * Whether a picked folder is plainly something other than a brain: it has a
 * name, the name is not a brain's, and it is not the folder that was taken
 * anyway on this device. A folder whose name cannot be read is not called
 * that, since nothing says it is not the brain.
 * @param {{name?: string}|null} handle The folder, as a handle.
 * @returns {boolean}
 */
export const notABrain = (handle) => {
    const name = brainName(handle)
    return name !== '' && !isBrainName(name) && name !== takenAnyway()
}

/**
 * The folder the last pick refused, until it is taken anyway, another pick
 * is made, or it is let go of.
 */
let refused = null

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
        // nothing is awaited before the picker: it must open from the click
        refused = null
        const handle = await window.showDirectoryPicker({
            id: 'proto-brain',
            mode: 'readwrite',
        })
        // refused before it is remembered, so a drive remembered before stays
        if (brainOnly && notABrain(handle)) {
            refused = handle
            throw notBrainError(handle)
        }
        await browserProvider.keep(handle)
        // another folder is the brain now: one taken anyway is let go of
        if (brainName(handle) !== takenAnyway()) {
            setTakenAnyway('')
        }
        return handle
    },

    /** Remembers a folder as the brain. */
    keep: (handle) => withStore('readwrite', (store) => store.put(handle, KEY)),

    /** Lets go of a refused folder: nothing of it was remembered. */
    letGo: async () => {
        refused = null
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
        await nativeProvider.letGo()
        const handle = nativeHandle(await fromPlugin(BrainFolder.pick()))
        // the plugin remembers a folder as it is picked, in place of the
        // one before: a folder taken anyway before is gone with it
        if (brainName(handle) !== takenAnyway()) {
            setTakenAnyway('')
        }
        // a refused folder stays with the plugin for now, so that it can
        // be taken anyway; letGo, the next pick or the watch forgets it
        if (brainOnly && notABrain(handle)) {
            refused = handle
            throw notBrainError(handle)
        }
        return handle
    },

    /** Remembers a folder as the brain: the plugin did, as it was picked. */
    keep: async () => {},

    /** Lets go of a refused folder, which the plugin still remembers. */
    letGo: async () => {
        if (refused) {
            refused = null
            await fromPlugin(BrainFolder.forget())
        }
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
 *     none is remembered after a refused pick. The refused folder can then
 *     be taken anyway (takeRefusedFolder) or let go of (dropRefusedFolder).
 * @returns {Promise<object>} The picked drive, as a handle.
 */
export const connectBrain = (options) => provider.connect(options)

/**
 * Takes the folder the last pick refused as the brain after all, for an
 * adult who knows it is one (a brain whose drive has a name nobody
 * expected). It is remembered, and it counts as the brain on this device,
 * when the editor next opens too, until another folder is picked.
 * @returns {Promise<object>} The folder, as a handle.
 * @throws {Error} With name 'NotFoundError' when no pick was refused.
 */
export const takeRefusedFolder = async () => {
    const handle = refused
    if (!handle) {
        throw namedError('NotFoundError', 'No folder was refused.')
    }
    await provider.keep(handle)
    setTakenAnyway(brainName(handle))
    refused = null
    return handle
}

/**
 * Lets go of the folder the last pick refused, if it was not taken anyway
 * (the pop-up that offered it was closed).
 * @returns {Promise<void>}
 */
export const dropRefusedFolder = () => provider.letGo()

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

/** Forgets the remembered drive, and that a folder was taken anyway. */
export const forgetBrain = () => {
    refused = null
    setTakenAnyway('')
    return provider.forget()
}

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
 *     that is not a brain (one picked before picks were checked, not one
 *     taken anyway since), so the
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
                    await forgetBrain()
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
