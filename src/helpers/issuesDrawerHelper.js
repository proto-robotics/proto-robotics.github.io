/*
 * The Issues drawer: a tab on the right of the editor that opens a list of
 * the program's problems, coloured by the worst of them (error, warning,
 * info). The line editor fills it from Pyrefly's diagnostics; the block
 * editor from the block linter (mods/blockLinter.js).
 */

import { button, on, tag } from 'ellipsi'

import { createDrawer, openDrawer } from './drawerHelper'
import { issueSign, issuesShownEvent, worstOf } from './issueSignHelper'

/**
 * One problem with the program.
 * @typedef {object} Issue
 * @property {'error'|'warning'|'info'} severity
 * @property {string} message What is wrong and how to fix it.
 * @property {string} [where] Where it is: "Line 3", "Spin block".
 * @property {() => void} [onClick] Shows where it is.
 */

/**
 * @param {string} severity
 * @returns {'error'|'warning'|'info'} A severity the drawer has a colour for.
 */
const severityOf = (severity) =>
    severity === 'warning' || severity === 'info' ? severity : 'error'

/**
 * @param {Issue[]} issues
 * @returns {{error: number, warning: number, info: number}} How many of each.
 */
export const countBySeverity = (issues = []) => {
    const counts = { error: 0, warning: 0, info: 0 }
    for (const issue of issues) {
        counts[severityOf(issue.severity)] += 1
    }
    return counts
}

/**
 * @param {Issue[]} issues
 * @returns {string} "2 errors, 1 warning found", or "No issues".
 */
const statusText = (issues) => {
    const { error, warning, info } = countBySeverity(issues)
    const parts = []
    if (error) {
        parts.push(`${error} error${error === 1 ? '' : 's'}`)
    }
    if (warning) {
        parts.push(`${warning} warning${warning === 1 ? '' : 's'}`)
    }
    if (info) {
        parts.push(`${info} info${info === 1 ? '' : 's'}`)
    }
    return parts.length ? `${parts.join(', ')} found` : 'No issues'
}

/**
 * Creates the Issues drawer.
 * @returns {{
 *   drawer: HTMLElement,
 *   tab: HTMLButtonElement,
 *   show: (issues: Issue[]) => void,
 *   checking: () => void,
 * }} `show` lists the issues (none: "No issues"); `checking` says a check
 *     is under way.
 */
export const createIssuesDrawer = () => {
    const Status = tag(
        'span',
        { id: 'verify-status', role: 'status', 'aria-live': 'polite' },
        'Not checked',
    )
    const List = tag('div', { id: 'verify-issues' })
    const { drawer, tab } = createDrawer({
        elementName: 'issues-drawer',
        tabId: 'issues-drawer-tab',
        panelId: 'issues-drawer-panel',
        tabLabel: 'Issues',
        panelContent: [tag('h2', 'Issues'), Status, List],
    })
    // the tab: the warning sign over its name, while there is an issue
    const { Sign, set: setSign } = issueSign()
    const Label = tag('span', { class: 'drawer-tab__label' }, 'Issues')
    tab.replaceChildren(Sign, Label)
    // a click in the drawer is not a click on the editor under it
    drawer.addEventListener('click', (event) => event.stopPropagation())

    const setStatus = (status, message) => {
        Status.textContent = message
        Status.dataset.status = status
        drawer.dataset.status = status
    }

    const item = (issue) => {
        const text = issue.where
            ? `${issue.where}: ${issue.message}`
            : issue.message
        const className = `verify-issue verify-issue-${severityOf(issue.severity)}`
        // one that shows where it is has a round arrow at its end, which
        // looks like a button to press (the whole row is one)
        const Go = () => {
            const Arrow = tag('span', { class: 'verify-issue__go', 'aria-hidden': 'true' })
            Arrow.innerHTML =
                '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" ' +
                'stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14"/><path d="m13 6 6 6-6 6"/></svg>'
            return Arrow
        }
        const Item = issue.onClick
            ? button(
                  { type: 'button', class: `${className} verify-issue-link`, title: 'Go to it' },
                  tag('span', { class: 'verify-issue__text' }, text),
                  Go(),
                  on('click', issue.onClick),
              )
            : tag('div', { class: className }, text)
        if (issue.blockId) {
            Item.dataset.blockId = issue.blockId
            Item.classList.toggle('verify-issue--focused', issue.blockId === focused)
        }
        return Item
    }

    /** The issues last shown, so one block's can be found in them. */
    let shown = []
    /** The block whose issues stay marked (its warning was pressed). */
    let focused = null

    /**
     * Opens the drawer, marks one block's issues and scrolls the list to them.
     * @param {string} blockId
     * @returns {HTMLElement[]} Their rows, or none when it has none.
     */
    const reveal = (blockId) => {
        focused = blockId
        const own = shown.filter((issue) => issue.blockId === blockId)
        if (!own.length) {
            return []
        }
        show(shown)
        openDrawer(drawer)
        const rows = [...List.querySelectorAll('[data-block-id]')].filter(
            (Item) => Item.dataset.blockId === blockId,
        )
        // the list scrolls to them (once the drawer has slid open)
        requestAnimationFrame(() => rows[0]?.scrollIntoView({ block: 'center', behavior: 'smooth' }))
        return rows
    }

    const show = (issues = []) => {
        shown = issues
        // every issue (the drawer scrolls)
        List.replaceChildren(...issues.map(item))
        Label.textContent = issues.length ? `Issues (${issues.length})` : 'Issues'
        const { error, warning } = countBySeverity(issues)
        setSign(worstOf({ error, warning }))
        // (Send to Brain wears the sign too, buildBrainButton.js)
        document.dispatchEvent(new CustomEvent(issuesShownEvent, { detail: { error, warning } }))
        setStatus(
            !issues.length
                ? 'success'
                : error
                  ? 'error'
                  : warning
                    ? 'warning'
                    : 'info',
            statusText(issues),
        )
    }

    const checking = () => {
        setStatus('checking', 'Checking...')
        Label.textContent = 'Checking'
        List.replaceChildren()
    }

    return { drawer, tab, show, checking, reveal }
}
