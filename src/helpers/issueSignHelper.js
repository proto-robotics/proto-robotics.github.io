/*
 * The warning sign of the program's issues, away from the blocks: a round
 * button with a white triangle and a "!", the same as a block's own sign
 * (mods.js signButtons). The Issues tab and Send to Brain wear it while
 * the program has an error or a warning, its colour fading slowly as the
 * block's does (styles.css, .issue-sign). The Issues drawer says what it
 * found with an event (issuesDrawerHelper.js), which they listen for.
 */

/** Fired on the document each time the Issues list is drawn again. */
export const issuesShownEvent = 'proto-issues-shown'

/**
 * @param {'error'|'warning'|null} severity The worst issue, or none.
 * @returns {string} The sign's SVG, or '' for none.
 */
const signSvg = (severity) =>
    severity
        ? '<svg viewBox="0 0 34 34" aria-hidden="true">' +
          '<circle class="issue-sign__back" cx="17" cy="17" r="15.5"/>' +
          '<path class="issue-sign__shape" transform="translate(5.8 6.36) scale(1.4)" ' +
          'd="M2,15Q-1,15 0.5,12L6.5,1.7Q8,-1 9.5,1.7L15.5,12Q17,15 14,15z"/>' +
          '<path class="issue-sign__mark" transform="translate(5.8 6.36) scale(1.4)" ' +
          'd="m7,4.8v3.16l0.27,2.27h1.46l0.27,-2.27v-3.16z M7,11h2v2h-2z"/>' +
          '</svg>'
        : ''

/**
 * A sign for a button or tab, shown and coloured by `set`.
 * @returns {{Sign: HTMLSpanElement, set: (severity: 'error'|'warning'|null) => void}}
 */
export const issueSign = () => {
    const Sign = document.createElement('span')
    Sign.className = 'issue-sign'
    Sign.hidden = true
    let now = undefined
    const set = (severity) => {
        if (severity === now) return
        now = severity
        Sign.hidden = !severity
        Sign.dataset.severity = severity ?? ''
        Sign.innerHTML = signSvg(severity)
    }
    return { Sign, set }
}

/**
 * The worst of some issue counts.
 * @param {{error?: number, warning?: number}} counts
 * @returns {'error'|'warning'|null}
 */
export const worstOf = ({ error = 0, warning = 0 } = {}) =>
    error ? 'error' : warning ? 'warning' : null
