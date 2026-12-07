/*
 * The drawers' tabs down the right of the editor (Cheatsheet, Code,
 * Issues) never lie on each other. Each sits at its own height from the
 * top of its own drawer (styles.css), and the drawers are in different
 * places: with a short window, or a tab grown longer (Issues with its sign
 * and count), one could reach over the next. Each tab that would is
 * pushed down, just below the one above it.
 */

/** The tabs, top to bottom. */
const TAB_IDS = ['cheatsheet-drawer-tab', 'code-drawer-tab', 'issues-drawer-tab']
/** The room between two tabs, in px. */
const GAP = 8

/**
 * Keeps the tabs apart from now on.
 * @returns {() => void} Stops.
 */
export const keepDrawerTabsApart = () => {
    let frame = 0
    const tabs = () => TAB_IDS.map((id) => document.getElementById(id)).filter(Boolean)
    const layout = () => {
        frame = 0
        const all = tabs()
        // (measured where they would be on their own)
        for (const Tab of all) Tab.style.translate = ''
        // the phone layout puts them elsewhere, along the top
        if (document.body.classList.contains('phone-layout')) return
        const placed = []
        for (const Tab of all) {
            const box = Tab.getBoundingClientRect()
            if (!box.height || !box.width) continue
            // pushed down past every tab above it in the same column
            let push = 0
            for (const above of placed) {
                const across = box.left < above.right && above.left < box.right
                if (across && box.top + push < above.bottom + GAP) push = above.bottom + GAP - box.top
            }
            if (push > 0) Tab.style.translate = `0 ${Math.ceil(push)}px`
            placed.push({ left: box.left, right: box.right, bottom: box.bottom + push })
        }
    }
    const soon = () => {
        if (!frame) frame = requestAnimationFrame(layout)
    }
    // a tab that grows or moves (a drawer opening), the window changing,
    // and a tab made later (the Code tab comes with the block editor)
    const sizes = new ResizeObserver(soon)
    const watched = new Set()
    const watch = () => {
        for (const Tab of tabs()) {
            if (!watched.has(Tab)) {
                watched.add(Tab)
                sizes.observe(Tab)
                sizes.observe(Tab.parentElement)
            }
        }
        soon()
    }
    window.addEventListener('resize', soon)
    document.addEventListener('transitionend', soon, true)
    const timer = setInterval(watch, 1000)
    watch()
    return () => {
        cancelAnimationFrame(frame)
        clearInterval(timer)
        sizes.disconnect()
        window.removeEventListener('resize', soon)
        document.removeEventListener('transitionend', soon, true)
    }
}
