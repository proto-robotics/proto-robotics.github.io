/*
 * The "Send to Brain" button in the toolbar (the brain is the robot's
 * controller, which shows up as a USB drive; see brainHelper.js). The first
 * time it reads "Connect Brain", explains what to do, and asks for the
 * drive; after that it writes the program straight to the drive. It is
 * always there: unplugged, it says so and offers to pick a drive again;
 * where the browser cannot write to a drive, it says that when clicked.
 */

import { button, on, tag } from 'ellipsi'

import {
    BrainState,
    connectBrain,
    sendToBrain,
    watchBrain,
} from '../helpers/brainHelper'
import {
    closeOnClickOutside,
    closePopUpEvent,
    PopUp,
} from '../helpers/popUpHelper'
import { getRoot } from '../helpers/rootHelper'
import { showToast } from '../helpers/toastHelper'

/**
 * Walks the learner through connecting the brain, then opens the folder
 * dialog from the popup's own button (the dialog may only open from a
 * click).
 * @returns {Promise<FileSystemDirectoryHandle|null>} The drive, or null
 *     when the popup was closed instead.
 */
const connectBrainWithHelp = () =>
    new Promise((resolve) => {
        let handle = null
        const Trouble = tag('p', { class: 'popup-trouble', role: 'alert' })
        Trouble.hidden = true
        const ChooseButton = button(
            'Choose the Brain',
            { type: 'button', class: 'brain-missing-choose' },
            on('click', async () => {
                ChooseButton.disabled = true
                Trouble.hidden = true
                try {
                    handle = await connectBrain()
                    Dialog.dispatchEvent(new Event(closePopUpEvent))
                } catch (error) {
                    // a cancelled dialog is no trouble; anything else is
                    // said in the popup, since the picker gave no sign
                    if (error.name !== 'AbortError') {
                        Trouble.textContent =
                            'The folder could not be opened here. ' +
                            (error.message || '')
                        Trouble.hidden = false
                    }
                } finally {
                    ChooseButton.disabled = false
                }
            }),
        )
        const Dialog = PopUp(
            tag('h2', 'Sending to the brain'),
            tag(
                'ol',
                { class: 'popup-steps' },
                tag(
                    'li',
                    'Plug the brain into this device with its USB cable ',
                    'and turn it on.',
                ),
                tag(
                    'li',
                    'Wait until it shows up as a drive, the way a USB ',
                    'stick does.',
                ),
                tag(
                    'li',
                    'Press Choose the Brain. In the window that opens, ',
                    'select that drive and allow access to it.',
                ),
            ),
            tag(
                'p',
                'This is only needed once. From then on Send to Brain ',
                'sends your program straight to it.',
            ),
            Trouble,
            ChooseButton,
        )
        // the dialog's close event, not the content's (PopUp hands its
        // children to the content element)
        Dialog.addEventListener('close', () => resolve(handle))
        getRoot().appendChild(Dialog)
    })

/**
 * The event dispatched on the window after every press of Send to Brain,
 * for a host that records whether sends work (PROTO Learn's tester sessions
 * and kit health). Its `detail` is `{ ok: true, brain }`, with the brain's
 * drive name (PROTO_BRAIN_V0305) when the drive has one, or
 * `{ ok: false, reason }`, the reason one of:
 *   no_brain     the remembered drive is not plugged in (NotFoundError)
 *   not_allowed  the browser or the app was not allowed to write to it
 *   write_failed writing the files failed some other way
 *   cancelled    the learner closed the connect pop-up or the picker
 *   other        nothing was tried: the program has a block that cannot
 *                run on the brain, or this browser cannot write to a drive
 * Documented in README.md.
 */
export const sendEvent = 'proto-ide:send'

/** The `reason` of a failed send, from the error the write threw. */
export const sendReason = (error) =>
    ({
        AbortError: 'cancelled',
        NotFoundError: 'no_brain',
        NotAllowedError: 'not_allowed',
    })[error?.name] ?? 'write_failed'

/**
 * Tells the page how a send went (see sendEvent).
 * @param {{ok: true, brain?: string}|{ok: false, reason: string}} detail
 */
const reportSend = (detail) => {
    window.dispatchEvent(new CustomEvent(sendEvent, { detail }))
}

/** @returns {string|undefined} The drive's name, when it has one. */
const driveName = (handle) =>
    typeof handle?.name === 'string' && handle.name ? handle.name : undefined

/**
 * Explains why nothing could be sent (the unplugged case has its own popup).
 * @param {Error} error What sendToBrain threw.
 * @returns {string} A sentence for the learner.
 */
const describeSendError = (error) =>
    error.name === 'NotAllowedError'
        ? 'The browser was not allowed to write to the brain.'
        : error.message

/**
 * Builds the Send to Brain button.
 * @param {object} options
 * @param {() => string} options.getProjectName The project's name, for
 *     the files that carry it.
 * @param {(projectName: string) => {name: string, text: string}[]}
 *     options.getProjectFiles The files to write (EditorMode.getProjectFiles
 *     of the current editor).
 * @param {() => string[]} [options.getBlockers] What keeps the program off
 *     the brain now (blocks that cannot run there), in words; it is not
 *     sent while there are any.
 * @param {boolean} [options.caption=false] A small line under the button
 *     that says what a press does next ("First time: connect the brain"),
 *     as its aria-label always does. The lesson chrome has it.
 * @returns {HTMLElement} The button, or with a caption, the button and the
 *     line under it in one element (`.brain-send`). It dispatches
 *     `proto-ide:send` on the window after every press (sendEvent).
 */
export const buildBrainButton = ({
    getProjectName,
    getProjectFiles,
    getBlockers = () => [],
    caption = false,
}) => {
    /** @type {FileSystemDirectoryHandle|null} The remembered drive. */
    let brainHandle = null
    /** Set where the browser cannot write to a drive. */
    let unsupported = false

    const explainUnsupported = () => {
        getRoot().appendChild(
            PopUp(
                'This browser does not support sending programs ',
                'to the brain, or has it switched off. ',
                'Chrome and Edge support it. ',
                'Save still downloads the project.',
            ),
        )
    }

    /**
     * @returns {Promise<{ok: true, brain?: string}|{ok: false, reason: string}>}
     *     How it went, as the send event says it. A write that fails
     *     throws instead.
     */
    const send = async () => {
        // a block that cannot run on the brain: say which, and send nothing
        const blockers = getBlockers()
        if (blockers.length) {
            getRoot().appendChild(
                PopUp(
                    tag('h2', 'This program cannot go to the brain yet'),
                    ...blockers.map((message) => tag('p', message)),
                ),
            )
            return { ok: false, reason: 'other' }
        }
        if (!brainHandle) {
            brainHandle = await connectBrainWithHelp()
            watch.refresh()
            if (!brainHandle) {
                return { ok: false, reason: 'cancelled' } // the popup was closed
            }
        }
        const projectName = getProjectName() || 'proto'
        await sendToBrain(brainHandle, getProjectFiles(projectName))
        setLabel('Sent')
        setTimeout(() => setLabel(stateLabel()), 1500)
        return { ok: true, brain: driveName(brainHandle) }
    }

    /**
     * The drive is not there: say what to check, and offer to try again
     * or to pick the drive again (the way out of a wrong pick, too). The
     * pick must start from the popup's own button, a click. A click
     * outside the pop-up closes it.
     */
    const explainMissing = () => {
        const close = () => Dialog.dispatchEvent(new Event(closePopUpEvent))
        // the same as pressing Send to Brain again, once the pop-up is gone
        const TryButton = button(
            'Try Sending Again',
            { type: 'button' },
            on('click', () => {
                close()
                BrainButton.click()
            }),
        )
        const ChooseButton = button(
            'Choose a Different Drive',
            { type: 'button' },
            on('click', async () => {
                ChooseButton.disabled = true
                try {
                    brainHandle = await connectBrain()
                    watch.refresh()
                    close()
                } catch (error) {
                    if (error.name !== 'AbortError') {
                        throw error
                    }
                } finally {
                    ChooseButton.disabled = false
                }
            }),
        )
        // what to check, in the order a kid would check it
        const Dialog = PopUp(
            tag('h2', { class: 'brain-missing-title' }, "Can't Find the Brain"),
            tag('p', 'Check that the brain is:'),
            tag(
                'ol',
                { class: 'brain-missing-checks' },
                tag('li', 'Plugged in to this computer'),
                tag('li', 'Switched on'),
            ),
            tag(
                'p',
                'If both are true, restart the brain: switch it off and on ',
                'again, then press Send to Brain. If it still is not found, ',
                'choose its drive again.',
            ),
            tag(
                'div',
                { class: 'brain-missing-buttons' },
                TryButton,
                ChooseButton,
            ),
        )
        closeOnClickOutside(Dialog)
        getRoot().appendChild(Dialog)
    }

    const BrainButton = button(
        'Send to Brain',
        { type: 'button', id: 'brain-button' },
        on('click', async () => {
            if (unsupported) {
                reportSend({ ok: false, reason: 'other' })
                explainUnsupported()
                return
            }
            BrainButton.disabled = true
            try {
                const outcome = await send()
                // the event goes first: a host that also reads toasts
                // stops once it has heard one
                reportSend(
                    outcome.ok && !outcome.brain ? { ok: true } : outcome,
                )
                if (outcome.ok) {
                    showToast('success', 'Sent to the brain')
                }
            } catch (error) {
                reportSend({ ok: false, reason: sendReason(error) })
                // a toast says it failed; a pop-up says what to do
                if (error.name !== 'AbortError') {
                    showToast(
                        'error',
                        'Sending failed',
                        error.name === 'NotFoundError'
                            ? "Can't find the brain"
                            : describeSendError(error),
                    )
                }
                if (error.name === 'NotFoundError') {
                    explainMissing()
                } else if (error.name !== 'AbortError') {
                    getRoot().appendChild(
                        PopUp(
                            'The program could not be sent. ' +
                                describeSendError(error),
                        ),
                    )
                }
                watch.refresh()
            } finally {
                BrainButton.disabled = false
            }
        }),
    )

    /** The small line under the button (lesson chrome), when there is one. */
    const Caption = caption
        ? tag('span', { class: 'brain-caption', 'aria-hidden': 'true' })
        : null

    /** The brain's state, as the watch last reported it. */
    let brainState = null
    /** @returns {string} The button's word for the state. */
    const stateLabel = () =>
        brainState === BrainState.NONE ? 'Connect Brain' : 'Send to Brain'
    const setLabel = (text) => {
        BrainButton.textContent = text
    }

    const watch = watchBrain((state, handle) => {
        brainHandle = handle
        brainState = state
        unsupported = state === BrainState.UNSUPPORTED
        BrainButton.hidden = false
        setLabel(stateLabel())
        // what a press does next, for a screen reader and (in lesson
        // chrome) in the line under the button
        const next = whatHappensNext[state] ?? whatHappensNext[BrainState.READY]
        BrainButton.setAttribute('aria-label', `${stateLabel()}: ${next}`)
        if (Caption) {
            Caption.textContent = next
        }
    })

    return Caption
        ? tag('div', { class: 'brain-send' }, BrainButton, Caption)
        : BrainButton
}

/** What a press of the button does next, by the brain's state. */
const whatHappensNext = {
    [BrainState.NONE]: 'First time: connect the brain',
    [BrainState.READY]: 'Puts your program on the brain',
    [BrainState.MISSING]: 'Plug in the brain, then press',
    [BrainState.UNSUPPORTED]: 'This browser cannot send',
}
