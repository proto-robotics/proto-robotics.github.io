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
import { issueSign, issuesShownEvent, worstOf } from '../helpers/issueSignHelper'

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
 * Explains why nothing could be sent (the unplugged case has its own popup).
 * @param {Error} error What sendToBrain threw.
 * @returns {string} A sentence for the learner.
 */
const describeSendError = (error) =>
    error.name === 'NotAllowedError'
        ? 'The browser was not allowed to write to the brain.'
        : error.message

/** How many of a kind of issue a pop-up lists before "and N more". */
const LISTED = 4

/**
 * The issues as a list in a pop-up: where each is, then what is wrong. One
 * that can show where it is (a block's) is a button: it closes the pop-up
 * and goes to its block.
 * @param {{message: string, where?: string, onClick?: () => void}[]} issues
 * @param {() => void} close Closes the pop-up.
 */
const issueList = (issues, close) =>
    tag(
        'ul',
        { class: 'send-issues' },
        ...issues.slice(0, LISTED).map((issue) => {
            const words = [issue.where ? tag('strong', `${issue.where}: `) : '', issue.message]
            return tag(
                'li',
                issue.onClick
                    ? button(
                          { type: 'button', class: 'send-issue' },
                          ...words,
                          on('click', () => {
                              close()
                              issue.onClick()
                          }),
                      )
                    : tag('span', ...words),
            )
        }),
        ...(issues.length > LISTED ? [tag('li', `and ${issues.length - LISTED} more, in Issues`)] : []),
    )

/** A pop-up's title with the warning sign before it. */
const signedTitle = (severity, words) => {
    const { Sign, set } = issueSign()
    set(severity)
    return tag('h2', { class: 'send-issues-title' }, Sign, tag('span', words))
}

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
 * @param {() => {severity: string, message: string, where?: string, onClick?: () => void}[]}
 *     [options.getIssues] The program's issues now (the Issues list's): an
 *     error keeps it off the brain, and a warning is asked about first.
 * @param {() => void} [options.openIssues] Opens the Issues list.
 * @returns {HTMLButtonElement} The button.
 */
export const buildBrainButton = ({
    getProjectName,
    getProjectFiles,
    getBlockers = () => [],
    getIssues = () => [],
    openIssues = null,
}) => {
    /** See Issues: closes the pop-up and opens the list. */
    const seeIssues = (close) =>
        openIssues
            ? button(
                  'See Issues',
                  { type: 'button', class: 'brain-missing-choose' },
                  on('click', () => {
                      close()
                      openIssues()
                  }),
              )
            : null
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

    /** @returns {Promise<boolean>} Whether the program was sent. */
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
            return false
        }
        // an error: it would not run as written, so it is not sent
        const issues = getIssues()
        const errors = issues.filter((issue) => issue.severity !== 'warning' && issue.severity !== 'info')
        if (errors.length) {
            const close = () => Dialog.dispatchEvent(new Event(closePopUpEvent))
            const Dialog = PopUp(
                signedTitle('error', 'Fix the errors first'),
                tag('p', `This code has ${errors.length === 1 ? 'an error' : `${errors.length} errors`}, so it can't go to the brain yet. Tap one to go to its block:`),
                issueList(errors, close),
                tag('div', { class: 'brain-missing-buttons' }, seeIssues(close)),
            )
            closeOnClickOutside(Dialog)
            getRoot().appendChild(Dialog)
            return false
        }
        // a warning: it runs, but likely not as meant; asked first
        const warnings = issues.filter((issue) => issue.severity === 'warning')
        if (warnings.length && !(await sendAnyway(warnings))) {
            return false
        }
        if (!brainHandle) {
            brainHandle = await connectBrainWithHelp()
            watch.refresh()
            if (!brainHandle) {
                return false // the popup was closed
            }
        }
        const projectName = getProjectName() || 'proto'
        await sendToBrain(brainHandle, getProjectFiles(projectName))
        Label.textContent = 'Sent'
        setTimeout(() => {
            Label.textContent = 'Send to Brain'
        }, 1500)
        return true
    }

    /**
     * Asks whether to send a program with warnings.
     * @returns {Promise<boolean>} Whether Send Anyway was picked.
     */
    const sendAnyway = (warnings) =>
        new Promise((resolve) => {
            let answer = false
            const close = () => Dialog.dispatchEvent(new Event(closePopUpEvent))
            const Dialog = PopUp(
                signedTitle('warning', 'Send with warnings?'),
                tag(
                    'p',
                    `This code will run, but there is probably a mistake in it: it may not do what you want. ${warnings.length === 1 ? 'Here is the warning' : 'Here are the warnings'} (tap one to go to its block):`,
                ),
                issueList(warnings, close),
                tag(
                    'div',
                    { class: 'brain-missing-buttons' },
                    button(
                        'Go Back',
                        { type: 'button', class: 'brain-missing-choose' },
                        on('click', close),
                    ),
                    seeIssues(close),
                    button(
                        'Send Anyway',
                        { type: 'button' },
                        on('click', () => {
                            answer = true
                            close()
                        }),
                    ),
                ),
            )
            Dialog.addEventListener('close', () => resolve(answer))
            // (closed without opening, it never fires close)
            Dialog.addEventListener(closePopUpEvent, () => queueMicrotask(() => !Dialog.isConnected && resolve(answer)))
            closeOnClickOutside(Dialog)
            getRoot().appendChild(Dialog)
        })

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

    // the program's warning sign before its name, while it has an issue
    // (issueSignHelper.js): an error keeps it from sending, a warning asks
    const { Sign, set: setSign } = issueSign()
    const Label = tag('span', 'Send to Brain')
    document.addEventListener(issuesShownEvent, (event) => setSign(worstOf(event.detail)))
    const BrainButton = button(
        Sign,
        Label,
        { type: 'button', id: 'brain-button' },
        on('click', async () => {
            if (unsupported) {
                explainUnsupported()
                return
            }
            BrainButton.disabled = true
            try {
                if (await send()) {
                    showToast('success', 'Sent to the brain')
                }
            } catch (error) {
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

    const watch = watchBrain((state, handle) => {
        brainHandle = handle
        unsupported = state === BrainState.UNSUPPORTED
        BrainButton.hidden = false
        Label.textContent =
            state === BrainState.NONE ? 'Connect Brain' : 'Send to Brain'
    })

    return BrainButton
}
