/*
 * The "Send to Brain" button in the toolbar (the brain is the robot's
 * controller, which shows up as a USB drive; see brainHelper.js). The first
 * time it reads "Connect Brain", explains what to do, and asks for the
 * drive; after that it writes the program straight to the drive. It is
 * always there: unplugged, it says so; where the browser cannot write to a
 * drive, it says that when clicked.
 *
 * Three things hold for every press:
 *   - In a lesson and in the app only a brain's drive is taken. A folder
 *     that is not one is refused as it is picked, with the picker offered
 *     again, and one remembered from before is forgotten. Under the
 *     refusal, small, is a way through for an adult who knows the folder
 *     is the brain (Use This Folder Anyway). The full IDE on a computer
 *     still writes to any folder, and says "Saved", not "Sent".
 *   - Whatever a press ends in (the note that says Sent, or a pop-up that
 *     says why not) has a way to choose the drive again.
 *   - The pop-ups name the device the editor runs on (this iPad, this
 *     computer) and are written for a child who reads at about grade 3.
 */

import { button, on, tag } from 'ellipsi'

import {
    BrainState,
    brainDevice,
    brainName,
    brainNameWords,
    connectBrain,
    dropRefusedFolder,
    notABrain,
    sendToBrain,
    takeRefusedFolder,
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
 * The step that opens the picker, in the words of what opens on this
 * device: the Files list on an iPad, the system's list in the Android app,
 * a folder window on a computer. How to know the brain in it is said in
 * brainHelper.js's words (brainNameWords), made from the names it takes.
 * @param {string} device What brainDevice() says.
 * @returns {string}
 */
const pickStep = (device) => {
    if (device === 'computer') {
        return (
            'Press Choose the Brain. A window opens. Pick the brain in it. ' +
            `${brainNameWords()} Then let the browser use it.`
        )
    }
    const then =
        device === 'iPad' || device === 'iPhone'
            ? 'Then tap Open.'
            : 'Then let the app use it.'
    return (
        'Press Choose the Brain. A list of places opens. Tap the brain. ' +
        `${brainNameWords()} ${then}`
    )
}

/**
 * What to say when the folder that was picked is not a brain.
 * @param {string} picked The folder's name.
 * @returns {string}
 */
const notBrainWords = (picked) =>
    'That is not the brain. ' +
    (picked ? `You picked ${picked}. ` : '') +
    `Pick the brain. ${brainNameWords()} ` +
    'If you do not see it, check the cable and the switch.'

/**
 * Walks the learner through connecting the brain, then opens the folder
 * dialog from the popup's own button (the dialog may only open from a
 * click). A folder that is refused is said in the pop-up, which stays open
 * with its button, so the picker is offered again; under it, small, an
 * adult who knows the folder is the brain can take it anyway.
 * @param {object} options
 * @param {string} options.device What brainDevice() says.
 * @param {boolean} [options.brainOnly] Take only a brain's drive.
 * @param {boolean} [options.again] A drive was chosen before: the title
 *     says so.
 * @param {string} [options.current] The name of the drive programs go to
 *     now, when there is one.
 * @returns {Promise<object|null>} The drive, or null when the popup was
 *     closed instead.
 */
const connectBrainWithHelp = ({
    device,
    brainOnly = false,
    again = false,
    current = '',
}) =>
    new Promise((resolve) => {
        let handle = null
        const Trouble = tag('p', { class: 'popup-trouble', role: 'alert' })
        Trouble.hidden = true
        const couldNotOpen = (error) => {
            Trouble.textContent =
                'The folder could not be opened here. ' + (error.message || '')
            Trouble.hidden = false
        }
        // the way through for a brain under a name nobody expected: an
        // adult takes the refused folder as the brain. On the page only
        // after a refusal, small, under the button.
        let Anyway = null
        const hideAnyway = () => {
            Anyway?.remove()
            Anyway = null
        }
        const offerAnyway = (picked) => {
            hideAnyway()
            const AnywayButton = button(
                'Use This Folder Anyway',
                {
                    type: 'button',
                    class: 'brain-choose-again brain-use-anyway',
                },
                on('click', async () => {
                    AnywayButton.disabled = true
                    try {
                        handle = await takeRefusedFolder()
                        Dialog.dispatchEvent(new Event(closePopUpEvent))
                    } catch (error) {
                        hideAnyway()
                        couldNotOpen(error)
                    }
                }),
            )
            Anyway = tag(
                'p',
                { class: 'brain-foot' },
                `For an adult: sure that ${picked || 'this folder'} ` +
                    'is the brain? ',
                AnywayButton,
            )
            ChooseButton.after(Anyway)
        }
        const ChooseButton = button(
            'Choose the Brain',
            { type: 'button', class: 'brain-missing-choose' },
            on('click', async () => {
                ChooseButton.disabled = true
                Trouble.hidden = true
                hideAnyway()
                try {
                    handle = await connectBrain({ brainOnly })
                    Dialog.dispatchEvent(new Event(closePopUpEvent))
                } catch (error) {
                    // a cancelled dialog is no trouble; anything else is
                    // said in the popup, since the picker gave no sign
                    if (error.name === 'NotBrainError') {
                        Trouble.textContent = notBrainWords(error.picked)
                        Trouble.hidden = false
                        offerAnyway(error.picked)
                    } else if (error.name !== 'AbortError') {
                        couldNotOpen(error)
                    }
                } finally {
                    ChooseButton.disabled = false
                }
            }),
        )
        const Dialog = PopUp(
            tag('h2', again ? 'Choose the Brain Again' : 'Connect the Brain'),
            ...(current
                ? [tag('p', `Your programs go to ${current} now.`)]
                : []),
            tag(
                'ol',
                { class: 'popup-steps' },
                tag('li', `Plug the brain into this ${device} with its cable.`),
                tag('li', 'Switch the brain on.'),
                tag('li', pickStep(device)),
            ),
            ...(again ? [] : [tag('p', 'You only do this one time.')]),
            Trouble,
            ChooseButton,
        )
        // the dialog's close event, not the content's (PopUp hands its
        // children to the content element). A refused folder that was not
        // taken is let go of first.
        Dialog.addEventListener('close', () => {
            dropRefusedFolder()
                .catch(() => {})
                .then(() => resolve(handle))
        })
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
 * A folder that is refused because it is not a brain is not an event of
 * its own: the pop-up stays open, and the press ends as the pick after it
 * does (`cancelled` when the learner gives up).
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
 * Says in one plain sentence why nothing was sent (a drive that is not
 * there has its own words).
 * @param {Error} error What sendToBrain threw.
 * @param {string} device What brainDevice() says.
 * @returns {string} A sentence for the learner.
 */
const describeSendError = (error, device) => {
    if (error.name !== 'NotAllowedError') {
        return 'The brain did not take the program.'
    }
    return device === 'computer'
        ? 'The browser was not allowed to write to the brain. ' +
              'Try again and allow it.'
        : `This ${device} was not allowed to write to the brain.`
}

/**
 * The key of the note that says how a send went (toastHelper.js), so there
 * is one such note at a time: the last send's.
 */
const SEND_KEY = 'brain-send'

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
 * @param {boolean} [options.caption=false] A small line under the button
 *     that says what a press does next ("First time: connect the brain"),
 *     as its aria-label always does. The lesson chrome has it, and it is
 *     how the button knows it is in a lesson: there only a brain's drive
 *     is taken, and no pop-up points to Export.
 * @returns {HTMLElement} The button, or with a caption, the button and the
 *     line under it in one element (`.brain-send`). It dispatches
 *     `proto-ide:send` on the window after every press (sendEvent).
 */
export const buildBrainButton = ({
    getProjectName,
    getProjectFiles,
    getBlockers = () => [],
    getIssues = () => [],
    openIssues = null,
    caption = false,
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
    /** What the editor runs on: 'iPad', 'computer'... */
    const device = brainDevice()
    /**
     * Whether only a brain's drive will do: in a lesson, and in the app,
     * where a child is sending to a robot (an adult can still take a
     * refused folder anyway). The full IDE on a computer keeps writing to
     * whatever folder was picked.
     */
    const brainOnly = caption || device !== 'computer'

    /** What can send, said plainly, with no button that is not there. */
    const explainUnsupported = () => {
        getRoot().appendChild(
            PopUp(
                tag(
                    'h2',
                    { class: 'brain-missing-title' },
                    device === 'computer'
                        ? 'This Browser Cannot Send'
                        : 'This App Cannot Send',
                ),
                tag(
                    'p',
                    device === 'computer'
                        ? 'This browser cannot send a program to the ' +
                              'brain. To send one, use the iPad app, or ' +
                              'Chrome or Edge on a computer.'
                        : 'This app cannot send a program to the brain.',
                ),
                // the lesson's toolbar has no Export
                ...(caption
                    ? []
                    : [tag('p', 'Export still downloads the project.')]),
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
            return { ok: false, reason: 'other' }
        }
        // a warning: it runs, but likely not as meant; asked first
        const warnings = issues.filter((issue) => issue.severity === 'warning')
        if (warnings.length && !(await sendAnyway(warnings))) {
            return { ok: false, reason: 'cancelled' }
        }
        if (!brainHandle) {
            brainHandle = await connectBrainWithHelp({ device, brainOnly })
            watch.refresh()
            if (!brainHandle) {
                return { ok: false, reason: 'cancelled' } // the popup was closed
            }
        }
        const projectName = getProjectName() || 'proto'
        await sendToBrain(brainHandle, getProjectFiles(projectName))
        // "Sent" is only for a brain; a folder is called a folder
        showResult(notABrain(brainHandle) ? 'Saved' : 'Sent')
        return { ok: true, brain: driveName(brainHandle) }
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
     * Picks the drive again, whatever the one remembered is doing, and
     * sends to the new one. Reached from the note that says Sent and from
     * every pop-up that says a send failed.
     */
    const chooseAgain = async () => {
        const picked = await connectBrainWithHelp({
            device,
            brainOnly,
            again: true,
            current: brainName(brainHandle),
        })
        // a refused pick in the app leaves no drive remembered
        watch.refresh()
        if (picked) {
            brainHandle = picked
            BrainButton.click()
        }
    }

    /**
     * Says the program is on the brain, in a note that is also the way to
     * choose the drive again: a press on it opens the pop-up for that. A
     * folder that is not a brain (the full IDE on a computer) is not said
     * to be one.
     */
    const saySent = () => {
        const folder = notABrain(brainHandle)
        showToast(
            'success',
            folder ? 'Saved to a folder' : 'Sent to the brain',
            folder
                ? `${brainName(brainHandle)} is not a brain. ` +
                      'Press here to choose the brain.'
                : 'Not the right brain? Press here.',
            { key: SEND_KEY },
        )
        // the key leaves one such note at a time
        document
            .querySelector(`.toast[data-key="${SEND_KEY}"]`)
            ?.addEventListener('click', chooseAgain)
    }

    /**
     * The send failed: say what to check, with one button to try again
     * (the same as pressing Send to Brain once the pop-up is gone), and
     * under a line the way to choose the drive again. The pick must start
     * from a button, a click. A click outside the pop-up closes it.
     * @param {Error} error What sendToBrain threw.
     */
    const explainFailure = (error) => {
        const close = () => Dialog.dispatchEvent(new Event(closePopUpEvent))
        const missing = error.name === 'NotFoundError'
        // a browser that was not allowed needs a yes, not a cable
        const checks =
            missing ||
            !(device === 'computer' && error.name === 'NotAllowedError')
        const TryButton = button(
            'Try Again',
            { type: 'button' },
            on('click', () => {
                close()
                BrainButton.click()
            }),
        )
        const ChooseButton = button(
            'Choose the Brain Again',
            { type: 'button', class: 'brain-choose-again' },
            on('click', () => {
                close()
                chooseAgain()
            }),
        )
        const Dialog = PopUp(
            tag(
                'h2',
                { class: 'brain-missing-title' },
                missing ? "Can't Find the Brain" : 'The Program Was Not Sent',
            ),
            ...(missing ? [] : [tag('p', describeSendError(error, device))]),
            // what to check, in the order a kid would check it
            ...(checks
                ? [
                      tag(
                          'ol',
                          { class: 'brain-missing-checks' },
                          tag(
                              'li',
                              `Is the cable in the brain and in this ${device}?`,
                          ),
                          tag('li', 'Is the brain switched on?'),
                      ),
                  ]
                : []),
            tag('div', { class: 'brain-missing-buttons' }, TryButton),
            tag(
                'p',
                { class: 'brain-foot' },
                'Still stuck? Switch the brain off and on, then try again. ',
                'If that does not help: ',
                ChooseButton,
            ),
            // what the write itself said, small, for whoever comes to help
            ...(!missing && error.message
                ? [tag('p', { class: 'brain-detail' }, error.message)]
                : []),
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
                    saySent()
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
                            : describeSendError(error, device),
                        { key: SEND_KEY },
                    )
                    explainFailure(error)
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
        Label.textContent = text
    }
    /** Set while the button says how a send went, so the watch leaves it. */
    let showingResult = false
    /** Says "Sent" on the button for a moment, then its usual word. */
    const showResult = (text) => {
        showingResult = true
        setLabel(text)
        setTimeout(() => {
            showingResult = false
            setLabel(stateLabel())
        }, 1500)
    }

    const watch = watchBrain(
        (state, handle) => {
            brainHandle = handle
            brainState = state
            unsupported = state === BrainState.UNSUPPORTED
            BrainButton.hidden = false
            // the first send's "Sent" is not written over by the watch
            // finding the drive that was just picked
            if (!showingResult) {
                setLabel(stateLabel())
            }
            // what a press does next, for a screen reader and (in lesson
            // chrome) in the line under the button
            const next =
                state === BrainState.UNSUPPORTED && device !== 'computer'
                    ? 'This app cannot send'
                    : (whatHappensNext[state] ??
                      whatHappensNext[BrainState.READY])
            BrainButton.setAttribute('aria-label', `${stateLabel()}: ${next}`)
            if (Caption) {
                Caption.textContent = next
            }
        },
        { brainOnly },
    )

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
