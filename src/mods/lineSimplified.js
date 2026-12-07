/*
 * The Python editor with the simplified menu on: the block editor's touch
 * tools, writing Python. All of it is off with the menu off (its looks are
 * styles under body.simplified, and every handler checks the switch).
 *
 *   - a key bar on top of the tablet's keyboard (Tab, Untab, the symbols
 *     Python needs, arrows), on a touch screen only
 *   - the category column and a panel of ready lines, from the blocks'
 *     own Python; a tap puts the line in at the cursor, indented to fit
 *   - Devices in the column: a tap adds a device's set-up line at the top
 *   - a ring on a line number (or a press held on a line): add a line over
 *     or under it, copy, delete, move it up or down, comment it out
 *   - a tap on a number opens the number pad (with a minus), and a tap on
 *     True or False or a device's name opens a bubble of choices, on a
 *     touch screen, so the keyboard stays down
 *   - each line marked with its category's colour, loop and if bodies with
 *     a guide, the blocks' warning sign on a line with a problem (a tap
 *     opens Issues there), and a View button for the text size
 */

import * as Blockly from 'blockly'
import { pythonGenerator } from 'blockly/python'
import { indentLess, indentMore, cursorCharLeft, cursorCharRight } from '@codemirror/commands'
import { Compartment, StateEffect } from '@codemirror/state'
import { Decoration, EditorView, ViewPlugin } from '@codemirror/view'

import { blockSet, categoryLooks, deviceKinds } from '../libraries/engine'
import { closeBoxNumberPad, openBoxNumberPad, usesNumberPad } from './numberPad'
import { openRingMenu } from './radialMenu'
import { allowPortrait } from '../helpers/screenTurnHelper'
import { historyChangeEvent } from '../classes/editorMode'

const isOn = () => document.body.classList.contains('simplified')

const el = (tagName, className, text) => {
    const node = document.createElement(tagName)
    if (className) node.className = className
    if (text != null) node.textContent = text
    return node
}

/** One indent step, as the editor (CodeMirror's default) and the blocks' Python indent. */
const INDENT = '  '

// ---- the blocks' own Python, as ready lines --------------------------------

/** The program's devices, from its set-up lines: name to kind. */
const devicesIn = (text) => {
    const found = new Map()
    for (const match of text.matchAll(/^(\w+)\s*=\s*(\w+)\(/gm)) {
        if (deviceKinds[match[2]]) found.set(match[1], match[2])
    }
    return found
}

/** The program's devices as the Devices pop-up keeps them (name, kind, port). */
const deviceListIn = (text) =>
    [...text.matchAll(/^(\w+)\s*=\s*(\w+)\(([^)]*)\)/gm)]
        .filter((match) => deviceKinds[match[2]])
        .map((match) => {
            const port = match[3].match(/port\s*=\s*(\w+)/)?.[1]
            return { kind: match[2], name: match[1], ...(port != null ? { port } : {}) }
        })

/**
 * Each category's blocks as Python: [{ category, colour, lines: [{ code,
 * value }] }]. A block that uses a device names one of the program's of
 * its kind (or the cheatsheet's example name).
 * @param {Map<string, string>} devices The program's, name to kind.
 */
const readyLines = (devices) => {
    const workspace = new Blockly.Workspace()
    pythonGenerator.init(workspace)
    const out = []
    try {
        for (const category of blockSet().cheatsheet) {
            const lines = []
            for (const entry of category.entries) {
                const deviceField = entry.blocklyTemplate?.find((part) => part.name === 'name')?.field?.()
                const kind = deviceField?.kind
                const name = kind
                    ? ([...devices].find(([, k]) => k === kind)?.[0] ?? deviceKinds[kind]?.preview ?? deviceKinds[kind]?.base)
                    : null
                let block = null
                try {
                    Blockly.Events.disable()
                    block = Blockly.serialization.blocks.append({ type: entry.name }, workspace, { recordUndo: false })
                    if (name && block.getField('name')) {
                        // (any name: the field may only know this editor's devices)
                        const field = block.getField('name')
                        field.doValueUpdate_?.(name)
                        if (field.getValue() !== name) field.value_ = name
                    }
                    let code = pythonGenerator.blockToCode(block)
                    const value = Array.isArray(code)
                    if (value) code = code[0]
                    code = String(code).replace(/\s+$/, '')
                    if (code) lines.push({ code, value, type: entry.name })
                } catch {
                    // a block that cannot be written alone: left out
                } finally {
                    block?.dispose(false)
                    Blockly.Events.enable()
                }
            }
            if (lines.length) {
                out.push({ category: category.name, colour: category.color ?? categoryLooks[category.name]?.color, lines })
            }
        }
    } finally {
        workspace.dispose()
    }
    return out
}

/** The word a line is mostly about: its first call (`robot.drive(`, `wait(`). */
const firstCall = (line) => line.match(/(?:^|[\s.(=])([A-Za-z_]\w*)\s*\(/)?.[1] ?? null

// ---- starting it -----------------------------------------------------------

/**
 * Starts the simplified tools on a Python editor.
 * @param {EditorView} view
 * @param {HTMLElement} Editor The element round the editor (positioned).
 * @param {{revealIssues?: (key: string) => void}} [hooks]
 * @returns {() => void} Stops them.
 */
export const startLineSimplified = (view, Editor, hooks = {}) => {
    const stops = []
    const listen = (target, type, handler, options) => {
        target.addEventListener(type, handler, options)
        stops.push(() => target.removeEventListener(type, handler, options))
    }
    const text = () => view.state.doc.toString()

    // ---- the app may turn to portrait while this editor shows ----
    const turn = () => allowPortrait(isOn() && view.dom.isConnected)
    listen(document, historyChangeEvent, turn)
    const bodyWatch = new MutationObserver(turn)
    bodyWatch.observe(document.body, { attributes: true, attributeFilter: ['class'] })
    stops.push(() => bodyWatch.disconnect())
    turn()

    // ---- the category colours of calls, from the ready lines ----
    /** A call's name to its category's colour (`drive` to Drivetrain's). */
    let callColours = new Map()
    let groups = []
    const learn = () => {
        groups = readyLines(devicesIn(text()))
        callColours = new Map()
        for (const group of groups) {
            for (const { code } of group.lines) {
                const call = firstCall(code.split('\n')[0])
                if (call && !callColours.has(call)) callColours.set(call, group.colour)
            }
        }
        // the flow words
        const flow = groups.find((group) => group.category === 'Flow')?.colour
        if (flow) for (const word of ['if', 'elif', 'else', 'while', 'for', 'def']) callColours.set(word, flow)
    }
    // (once the blocks are all registered)
    requestAnimationFrame(() => {
        learn()
        view.dispatch({ effects: [] })
    })

    // ---- the look: a colour stripe per line, guides in bodies ----
    const lineLook = ViewPlugin.fromClass(
        class {
            constructor(v) {
                this.decorations = this.build(v)
            }
            update(update) {
                if (update.docChanged || update.viewportChanged || update.transactions.length) {
                    this.decorations = this.build(update.view)
                }
            }
            build(v) {
                const marks = []
                for (const { from, to } of v.visibleRanges) {
                    for (let pos = from; pos <= to; ) {
                        const line = v.state.doc.lineAt(pos)
                        const words = line.text.trim()
                        const depth = Math.floor((line.text.match(/^ */)[0].length) / INDENT.length)
                        const keyword = words.match(/^(if|elif|else|while|for|def)\b/)?.[1]
                        const colour = words && !words.startsWith('#') ? callColours.get(keyword ?? firstCall(words)) : null
                        if (colour || depth) {
                            marks.push(
                                Decoration.line({
                                    attributes: {
                                        class: 'proto-code-line',
                                        style: `${colour ? `--line-colour: ${colour};` : ''} --depth: ${depth};`,
                                    },
                                }).range(line.from),
                            )
                        }
                        pos = line.to + 1
                    }
                }
                return Decoration.set(marks)
            }
        },
        { decorations: (plugin) => plugin.decorations },
    )
    view.dispatch({ effects: StateEffect.appendConfig.of(lineLook) })

    // ---- putting code in ----
    const lineAtCursor = () => view.state.doc.lineAt(view.state.selection.main.head)
    const indentOf = (line) => line.text.match(/^ */)[0]
    /** The indent a new line under `line` takes (one more after a colon). */
    const indentUnder = (line) => indentOf(line) + (/:\s*(#.*)?$/.test(line.text) ? INDENT : '')
    /**
     * Puts ready code in: a value at the cursor; a line (or lines) on the
     * cursor's line if it is empty, else under it (or over/under `at`).
     * @param {{code: string, value: boolean}} ready
     * @param {{line: number, where: 'above' | 'below'}} [at]
     */
    const putIn = (ready, at = null) => {
        if (ready.value && !at) {
            view.dispatch(view.state.replaceSelection(ready.code))
            return
        }
        const doc = view.state.doc
        let line = at ? doc.line(at.line) : lineAtCursor()
        let indent
        let from
        let to
        let before = ''
        let after = ''
        if (at?.where === 'above') {
            indent = indentOf(line)
            from = to = line.from
            after = '\n'
        } else if (!at && (!line.text.trim() || line.text.trim() === 'pass')) {
            // an empty line (or a body's pass): the code goes on it, at the
            // indent above it
            const above = line.number > 1 ? doc.line(line.number - 1) : null
            indent = line.text.trim() ? indentOf(line) : line.text || (above ? indentUnder(above) : '')
            from = line.from
            to = line.to
        } else {
            indent = indentUnder(line)
            from = to = line.to
            before = '\n'
        }
        const body = ready.code
            .split('\n')
            .map((part, i) => (i === 0 ? indent : indent) + part)
            .join('\n')
        const insert = before + body + after
        // the cursor at the end of the first line put in; in a loop or an
        // if, on its body's pass (the next line tapped goes in its place)
        const parts = ready.code.split('\n')
        const firstEnd = from + before.length + indent.length + parts[0].length
        const bodyEnd = parts[1]?.trim() === 'pass' ? firstEnd + 1 + indent.length + parts[1].length : firstEnd
        view.dispatch({
            changes: { from, to, insert },
            selection: { anchor: bodyEnd },
            scrollIntoView: true,
            userEvent: 'input',
        })
        learnSoon()
    }
    let learnTimer = 0
    const learnSoon = () => {
        clearTimeout(learnTimer)
        learnTimer = setTimeout(() => {
            learn()
            view.dispatch({ effects: [] })
        }, 300)
    }
    listen(view.dom, 'input', learnSoon)

    // ---- the category column, and the panel of ready lines ----
    const Column = el('nav', 'canvas-categories line-categories')
    Column.setAttribute('aria-label', 'Code categories')
    Editor.append(Column)
    let Panel = null
    let target = null // { line, where } from a line's ring
    const closePanel = () => {
        Panel?.remove()
        Panel = null
        target = null
        for (const Button of Column.children) Button.classList.remove('is-open')
    }
    const DEVICES = 'Devices'
    const openPanel = (name) => {
        const keepTarget = target
        closePanel()
        target = keepTarget
        if (!isOn()) return
        const group = groups.find((each) => each.category === name)
        const colour = group?.colour ?? categoryLooks[name]?.color ?? '#6B7280'
        Panel = el('div', 'block-grid line-panel')
        Panel.style.setProperty('--colour', colour)
        Panel.style.left = `${Column.getBoundingClientRect().right - Editor.getBoundingClientRect().left + 12}px`
        const Inner = el('div', 'block-grid__panel')
        const Head = el('div', 'block-grid__head')
        const icon = categoryLooks[name]?.icon
        if (icon) {
            const Image = el('img')
            Image.src = icon
            Image.alt = ''
            Head.append(Image)
        }
        Head.append(el('b', null, target ? `${name}: ${target.where === 'above' ? 'over' : 'under'} line ${target.line}` : name))
        const Body = el('div', 'block-grid__body')
        const tile = (label, act, title = label) => {
            const Tile = el('button', 'block-grid__tile line-panel__tile')
            Tile.type = 'button'
            Tile.title = title
            Tile.append(el('code', null, label))
            // (the editor keeps its cursor, and no keyboard comes up)
            Tile.addEventListener('pointerdown', (event) => event.preventDefault())
            Tile.addEventListener('click', () => {
                const at = target
                closePanel()
                act(at)
            })
            Body.append(Tile)
        }
        if (name === DEVICES) {
            for (const [kindName, kind] of Object.entries(deviceKinds)) {
                if (typeof kind.fresh !== 'function' || typeof kind.code !== 'function') continue
                let line = ''
                try {
                    line = kind.code(kind.fresh(deviceListIn(text())))
                } catch {
                    continue
                }
                tile(`+ ${line}`, () => addDeviceLine(line), `Add a ${kind.label ?? kindName}`)
            }
        } else {
            for (const ready of group?.lines ?? []) tile(ready.code, (at) => putIn(ready, at))
        }
        Inner.append(Head, Body)
        Panel.append(Inner)
        Editor.append(Panel)
        for (const Button of Column.children) Button.classList.toggle('is-open', Button.dataset.tab === name)
    }
    /** A device's set-up line, under the program's first lines and its other devices. */
    const addDeviceLine = (line) => {
        const doc = view.state.doc
        let after = 0
        for (let n = 1; n <= doc.lines; n++) {
            const words = doc.line(n).text.trim()
            if (/^(from|import)\b/.test(words) || /^\w+\s*=\s*\w+\(/.test(words)) after = n
            else if (words) break
        }
        const pos = after ? doc.line(after).to : 0
        view.dispatch({ changes: { from: pos, insert: after ? `\n${line}` : `${line}\n` }, userEvent: 'input' })
        learnSoon()
    }
    const columnButton = (name, picture) => {
        const Button = el('button', 'canvas-category')
        Button.type = 'button'
        Button.dataset.tab = name
        Button.style.setProperty('--colour', groups.find((g) => g.category === name)?.colour ?? '#6B7280')
        Button.append(picture, el('span', null, name))
        Button.addEventListener('pointerdown', (event) => event.preventDefault())
        Button.addEventListener('click', () => (Button.classList.contains('is-open') ? closePanel() : openPanel(name)))
        Column.append(Button)
    }
    const fillColumn = () => {
        Column.replaceChildren()
        for (const group of groups) {
            const Image = el('img')
            Image.src = categoryLooks[group.category]?.icon ?? ''
            Image.alt = ''
            columnButton(group.category, Image)
        }
        Column.append(el('hr'))
        const Glyph = el('span', 'canvas-category__glyph')
        Glyph.innerHTML =
            '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><rect width="16" height="16" x="4" y="4" rx="2"/><rect width="6" height="6" x="9" y="9" rx="1"/><path d="M15 2v2M15 20v2M2 15h2M2 9h2M20 15h2M20 9h2M9 2v2M9 20v2"/></svg>'
        columnButton(DEVICES, Glyph)
        Column.lastChild.style.setProperty('--colour', '#4E4E4E')
    }
    requestAnimationFrame(() => requestAnimationFrame(fillColumn))
    // a press off the panel and the column closes the panel
    listen(document, 'pointerdown', (event) => {
        if (Panel && !Panel.contains(event.target) && !Column.contains(event.target)) closePanel()
    }, true)

    // the hint in a program with nothing in it yet
    const Hint = el('div', 'line-hint', 'Tap a category to add your first line')
    Editor.append(Hint)
    const showHint = () => {
        const rest = text().replace(blockSet().preamble ?? '', '').trim()
        Hint.hidden = Boolean(rest)
    }
    showHint()
    listen(view.dom, 'input', showHint)
    view.dispatch({ effects: StateEffect.appendConfig.of(EditorView.updateListener.of((update) => update.docChanged && showHint())) })

    // ---- the keyboard: only after the ring's Type ----
    // (on a touch screen with the simplified menu on, a tap in the code
    // moves the cursor and no keyboard comes up; Type in a line's ring
    // brings it up, and it stays until the code loses the focus or the
    // keyboard is put away)
    let typing = false
    const keyboardMode = new Compartment()
    const keyboardAttrs = () =>
        EditorView.contentAttributes.of(isOn() && usesNumberPad() && !typing ? { inputmode: 'none' } : {})
    view.dispatch({ effects: StateEffect.appendConfig.of(keyboardMode.of(keyboardAttrs())) })
    const setTyping = (on) => {
        typing = on
        view.dispatch({ effects: keyboardMode.reconfigure(keyboardAttrs()) })
    }
    const keyboardWatch = new MutationObserver(() => setTyping(typing))
    keyboardWatch.observe(document.body, { attributes: true, attributeFilter: ['class'] })
    stops.push(() => keyboardWatch.disconnect())
    listen(view.contentDOM, 'blur', () => typing && setTyping(false))
    // the keyboard put away (the page grows back): no more typing
    // (the tallest the page has been at this width: a turn of the screen
    // starts again)
    let tallest = innerHeight
    let wide = innerWidth
    let keyboardWasUp = false
    listen(window, 'resize', () => {
        if (innerWidth !== wide) {
            wide = innerWidth
            tallest = innerHeight
            keyboardWasUp = false
            return
        }
        tallest = Math.max(tallest, innerHeight)
        const up = innerHeight < tallest - 120
        if (typing && keyboardWasUp && !up) setTyping(false)
        keyboardWasUp = up
    })
    /** Brings the keyboard up with the cursor at the end of a line. */
    const typeOn = (number) => {
        const end = view.state.doc.line(Math.min(number, view.state.doc.lines)).to
        view.contentDOM.blur()
        setTyping(true)
        view.dispatch({ selection: { anchor: end }, scrollIntoView: true })
        view.focus()
    }

    // ---- a line's ring ----
    const lineRing = (number, Anchor) => {
        const doc = view.state.doc
        if (number < 1 || number > doc.lines) return
        const line = () => view.state.doc.line(number)
        const change = (changes, anchor) => view.dispatch({ changes, ...(anchor != null ? { selection: { anchor } } : {}), userEvent: 'input' })
        const swap = (a, b) => {
            const first = view.state.doc.line(a)
            const second = view.state.doc.line(b)
            change({ from: first.from, to: second.to, insert: `${second.text}\n${first.text}` })
        }
        openRingMenu(Anchor, [
            { icon: 'above', label: 'Add Above', colour: '#34B27D', act: () => askWhere(number, 'above') },
            { icon: 'below', label: 'Add Below', colour: '#34B27D', act: () => askWhere(number, 'below') },
            ...(usesNumberPad() ? [{ icon: 'keyboard', label: 'Type', act: () => typeOn(number) }] : []),
            {
                icon: 'copy',
                label: 'Copy',
                act: () => {
                    const { to, text: words } = line()
                    change({ from: to, insert: `\n${words}` })
                },
            },
            {
                icon: 'moveUp',
                label: 'Up',
                act: () => number > 1 && swap(number - 1, number),
            },
            {
                icon: 'moveDown',
                label: 'Down',
                act: () => number < view.state.doc.lines && swap(number, number + 1),
            },
            {
                icon: 'comment',
                label: line().text.trim().startsWith('#') ? 'Uncomment' : 'Comment',
                act: () => {
                    const { from, text: words } = line()
                    const at = from + indentOf({ text: words }).length
                    if (words.trimStart().startsWith('# ')) change({ from: at, to: at + 2 })
                    else if (words.trimStart().startsWith('#')) change({ from: at, to: at + 1 })
                    else change({ from: at, insert: '# ' })
                },
            },
            {
                icon: 'trash',
                label: 'Delete',
                colour: '#E5484D',
                act: () => {
                    const { from, to } = line()
                    const all = view.state.doc
                    change(number < all.lines ? { from, to: to + 1 } : { from: Math.max(0, from - 1), to })
                },
            },
        ])
    }
    /** Add a line over or under one: the column's categories, then a tap in the panel. */
    const askWhere = (number, where) => {
        target = { line: number, where }
        const first = groups[0]?.category
        if (first) openPanel(first)
    }
    // a tap on a line number
    listen(view.dom, 'click', (event) => {
        if (!isOn()) return
        const number = event.target.closest?.('.cm-lineNumbers .cm-gutterElement')
        if (!number || !Number(number.textContent)) return
        lineRing(Number(number.textContent), number)
    })
    // a press held still on a line (not on a number or a choice word)
    let hold = null
    const dropHold = () => {
        if (!hold) return
        clearTimeout(hold.timer)
        hold = null
    }
    listen(view.contentDOM, 'pointerdown', (event) => {
        dropHold()
        if (!isOn() || event.button !== 0 || !usesNumberPad()) return
        const point = { x: event.clientX, y: event.clientY }
        hold = {
            point,
            timer: setTimeout(() => {
                const pos = view.posAtCoords(point)
                dropHold()
                if (pos == null) return
                const number = view.state.doc.lineAt(pos).number
                const gutter = [...view.dom.querySelectorAll('.cm-lineNumbers .cm-gutterElement')].find(
                    (each) => Number(each.textContent) === number,
                )
                view.contentDOM.blur()
                lineRing(number, gutter ?? view.contentDOM)
            }, 450),
        }
    }, true)
    listen(document, 'pointermove', (event) => {
        if (hold && Math.hypot(event.clientX - hold.point.x, event.clientY - hold.point.y) > 6) dropHold()
    }, true)
    listen(document, 'pointerup', dropHold, true)
    listen(document, 'pointercancel', dropHold, true)

    // ---- a tap on a value: the number pad, or a bubble of choices ----
    /** The value under a point: a number, True/False, or a device's name. */
    const valueAt = (point) => {
        const pos = view.posAtCoords(point, false)
        if (pos == null) return null
        const line = view.state.doc.lineAt(pos)
        const offset = pos - line.from
        // (the word round the position, or just before it)
        for (const match of line.text.matchAll(/-?\d+(?:\.\d+)?|[A-Za-z_]\w*/g)) {
            const start = match.index
            const end = start + match[0].length
            if (offset < start || offset > end) continue
            if (line.text.slice(0, start).includes('#')) return null
            const word = match[0]
            const range = { from: line.from + start, to: line.from + end, word }
            // (the finger on the word itself, not past the end of the line)
            const left = view.coordsAtPos(range.from)
            const right = view.coordsAtPos(range.to)
            if (!left || !right || point.x < left.left - 4 || point.x > right.right + 4 || point.y < left.top - 4 || point.y > left.bottom + 4) {
                return null
            }
            if (/^-?\d/.test(word)) return { ...range, kind: 'number' }
            if (word === 'True' || word === 'False') return { ...range, kind: 'choice', choices: ['True', 'False'] }
            const devices = devicesIn(text())
            if (devices.has(word)) {
                const kind = devices.get(word)
                const same = [...devices].filter(([, k]) => k === kind).map(([name]) => name)
                if (same.length > 1) return { ...range, kind: 'choice', choices: same }
            }
            return null
        }
        return null
    }
    let editing = null
    const stopEditing = () => {
        if (!editing) return
        closeBoxNumberPad()
        editing.Box?.remove()
        editing.List?.remove()
        editing = null
    }
    const editNumber = (value) => {
        const start = view.coordsAtPos(value.from)
        const end = view.coordsAtPos(value.to)
        if (!start || !end) return
        const Box = el('input', 'line-number-box')
        Box.value = value.word
        Box.setAttribute('inputmode', 'none')
        const box = Editor.getBoundingClientRect()
        Box.style.left = `${start.left - box.left - 4}px`
        Box.style.top = `${start.top - box.top - 3}px`
        Box.style.width = `${Math.max(end.left - start.left + 18, 36)}px`
        Editor.append(Box)
        let range = { from: value.from, to: value.to }
        Box.addEventListener('input', () => {
            const words = Box.value
            view.dispatch({ changes: { ...range, insert: words }, userEvent: 'input' })
            range = { from: range.from, to: range.from + words.length }
            Box.style.width = `${Math.max(words.length + 2, 3)}ch`
        })
        Box.addEventListener('keydown', (event) => {
            if (event.key === 'Enter') stopEditing()
        })
        editing = { Box }
        Box.focus({ preventScroll: true })
        Box.select()
        openBoxNumberPad({}, Box)
    }
    const editChoice = (value) => {
        const start = view.coordsAtPos(value.from)
        if (!start) return
        const List = el('div', 'device-dropdown__list line-choices')
        for (const choice of value.choices) {
            const Choice = el('button', 'device-dropdown__choice', choice)
            Choice.type = 'button'
            Choice.setAttribute('aria-selected', String(choice === value.word))
            Choice.addEventListener('pointerdown', (event) => event.preventDefault())
            Choice.addEventListener('click', () => {
                view.dispatch({ changes: { from: value.from, to: value.to, insert: choice }, userEvent: 'input' })
                stopEditing()
                learnSoon()
            })
            List.append(Choice)
        }
        document.body.append(List)
        const list = List.getBoundingClientRect()
        const left = Math.min(Math.max(8, start.left - list.width / 2 + 20), innerWidth - list.width - 8)
        List.style.left = `${left}px`
        List.style.top = `${start.bottom + 10}px`
        List.style.setProperty('--pointer', `${start.left + 20 - left}px`)
        editing = { List }
    }
    // (on the press: the editor must not take it, or the keyboard comes up)
    let tapValue = null
    listen(view.contentDOM, 'pointerdown', (event) => {
        tapValue = null
        if (!isOn() || !usesNumberPad() || event.button !== 0) return
        const value = valueAt({ x: event.clientX, y: event.clientY })
        if (!value) return
        event.preventDefault()
        event.stopPropagation()
        tapValue = { value, x: event.clientX, y: event.clientY }
    }, true)
    listen(view.contentDOM, 'touchstart', (event) => {
        if (tapValue) event.preventDefault()
    }, { capture: true, passive: false })
    // a plain tap in the code: the cursor where the finger was (Android
    // puts it at the start of the program for a tap right of a line's end)
    let plainTap = null
    listen(view.contentDOM, 'pointerdown', (event) => {
        plainTap = isOn() && usesNumberPad() && !tapValue && event.button === 0 ? { x: event.clientX, y: event.clientY } : null
    })
    listen(view.contentDOM, 'pointerup', (event) => {
        const tap = plainTap
        plainTap = null
        if (!tap || Math.hypot(event.clientX - tap.x, event.clientY - tap.y) > 8) return
        const pos = view.posAtCoords(tap, false)
        if (pos == null) return
        // (after the browser's own placing)
        setTimeout(() => view.dispatch({ selection: { anchor: pos }, userEvent: 'select.pointer' }), 30)
    })
    listen(view.contentDOM, 'pointerup', (event) => {
        const tap = tapValue
        tapValue = null
        if (!tap || Math.hypot(event.clientX - tap.x, event.clientY - tap.y) > 8) return
        event.preventDefault()
        event.stopPropagation()
        stopEditing()
        if (tap.value.kind === 'number') editNumber(tap.value)
        else editChoice(tap.value)
    }, true)
    // a press anywhere else ends the edit
    listen(document, 'pointerdown', (event) => {
        if (!editing) return
        if (editing.Box?.contains(event.target) || editing.List?.contains(event.target)) return
        if (event.target.closest?.('.box-number-pad')) return
        stopEditing()
    }, true)

    // ---- a problem's sign: Issues at that line ----
    listen(view.dom, 'click', (event) => {
        if (!isOn()) return
        const sign = event.target.closest?.('.cm-lint-marker')
        if (!sign) return
        const box = sign.getBoundingClientRect()
        const pos = view.posAtCoords({ x: view.contentDOM.getBoundingClientRect().left + 4, y: box.top + box.height / 2 })
        if (pos == null) return
        hooks.revealIssues?.(`line-${view.state.doc.lineAt(pos).number}`)
    })

    // ---- the key bar on top of the keyboard ----
    const Keys = el('div', 'code-keys')
    Keys.setAttribute('role', 'toolbar')
    Keys.setAttribute('aria-label', 'Code keys')
    const key = (label, act, title = label, className = '') => {
        const Key = el('button', `code-keys__key ${className}`.trim(), label)
        Key.type = 'button'
        Key.title = title
        Key.setAttribute('aria-label', title)
        // (the editor keeps the focus, and the keyboard stays up)
        Key.addEventListener('pointerdown', (event) => event.preventDefault())
        Key.addEventListener('click', () => {
            act()
            view.focus()
        })
        Keys.append(Key)
    }
    const type = (words) => () => view.dispatch(view.state.replaceSelection(words), { userEvent: 'input' })
    key('Tab ⇥', () => indentMore(view), 'Indent', 'code-keys__key--wide')
    key('⇤', () => indentLess(view), 'Unindent')
    for (const symbol of ['(', ')', ':', '=', '"', ',', '.', '#', '_']) key(symbol, type(symbol))
    key('←', () => cursorCharLeft(view), 'Left')
    key('→', () => cursorCharRight(view), 'Right')
    stops.push(() => Keys.remove())
    const placeKeys = () => {
        const show = isOn() && usesNumberPad() && view.hasFocus && typing
        // (put on the page when first wanted: the page is built after this)
        if (show && !Keys.isConnected) document.body.append(Keys)
        Keys.classList.toggle('is-shown', show)
        if (!show) return
        const visible = window.visualViewport
        const below = visible ? Math.max(0, innerHeight - (visible.offsetTop + visible.height)) : 0
        Keys.style.bottom = `${below}px`
        // the line being typed stays above the bar
        const head = view.state.selection.main.head
        const at = view.coordsAtPos(head)
        const bar = Keys.getBoundingClientRect()
        if (at && at.bottom > bar.top - 8) {
            view.scrollDOM.scrollTop += at.bottom - bar.top + 24
        }
    }
    listen(view.contentDOM, 'focus', () => setTimeout(placeKeys, 50))
    listen(view.contentDOM, 'blur', () => setTimeout(placeKeys, 50))
    listen(window, 'resize', () => setTimeout(placeKeys, 50))
    if (window.visualViewport) {
        listen(window.visualViewport, 'resize', placeKeys)
        listen(window.visualViewport, 'scroll', placeKeys)
    }
    view.dispatch({
        effects: StateEffect.appendConfig.of(EditorView.updateListener.of((update) => update.selectionSet && Keys.classList.contains('is-shown') && placeKeys())),
    })

    // ---- View: the text's size ----
    const SIZES = [14, 16, 18.67, 21, 24, 28]
    let size = Number(localStorage.getItem('lineTextSize')) || 18.67
    const applySize = () => Editor.style.setProperty('--code-size', `${size}px`)
    applySize()
    const ViewButton = el('button', 'canvas-ring-button canvas-view-button line-view-button')
    ViewButton.type = 'button'
    ViewButton.setAttribute('aria-label', 'View')
    ViewButton.innerHTML =
        '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0"/><circle cx="12" cy="12" r="3"/></svg>'
    const resize = (way) => {
        const at = SIZES.findIndex((each) => each >= size - 0.01)
        size = SIZES[Math.min(Math.max((at < 0 ? SIZES.length - 1 : at) + way, 0), SIZES.length - 1)]
        try {
            localStorage.setItem('lineTextSize', String(size))
        } catch {
            // (not kept: the size still changes)
        }
        applySize()
        view.requestMeasure()
    }
    ViewButton.addEventListener('click', () =>
        openRingMenu(ViewButton, [
            { icon: 'zoomIn', label: 'Bigger', act: () => resize(1) },
            { icon: 'zoomOut', label: 'Smaller', act: () => resize(-1) },
        ]),
    )
    Editor.append(ViewButton)

    return () => {
        stopEditing()
        closePanel()
        dropHold()
        clearTimeout(learnTimer)
        for (const stop of stops) stop()
        Column.remove()
        Hint.remove()
        ViewButton.remove()
    }
}
