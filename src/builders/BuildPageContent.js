/*
 * The coding page: the top bar with the toolbar, one of the two editors
 * (block or line, switchable, the block editor with its Devices pop-up),
 * and the cheatsheet drawer.
 */

import { blockSet } from '../libraries/engine'
import { button, header, on, span, tag } from 'ellipsi'

import buildBlockMode from './buildBlockMode'
import { buildBrainButton } from './buildBrainButton'
import {
    buildCheatSheetContent,
    cheatSheetBlockElementNumbers,
} from './buildCheatSheetContent'
import buildLineMode from './buildLineMode'
import { buildSiteNav, watchHeaderHeight } from './buildSiteChrome'
import { EditorMode, historyChangeEvent } from '../classes/editorMode'
import createCheatSheetDrawer from '../helpers/cheatSheetDrawerHelper'
import { watchPhoneLayout } from '../helpers/phoneLayoutHelper'
import { ensureProjectName } from '../helpers/popUpHelper'
import { openRingMenu, toggleMinimapEvent } from '../mods/radialMenu'

/**
 * Builds the coding page and its two editor modes.
 * @param {object} toolbox Blockly toolbox configuration.
 * @param {object} [options] Parsed editor parameters (readEditorParams).
 *     `mode` picks the starting editor when the URL names one; the block
 *     limits apply to the block editor.
 * @returns {HTMLElement[]} Top-level page elements.
 */
export default (
    toolbox,
    { maxBlocks, maxInstances, codePreview = true } = {},
) => {
    const blockMode = buildBlockMode(toolbox, {
        maxBlocks,
        maxInstances,
        codePreview,
        devices: true,
        blockTypes: blockSet().blockTypes,
    })
    const lineMode = buildLineMode()

    /** @type {EditorMode} The current editor mode. */
    let currentMode = null
    /** Container holding whichever editor mode is active. */
    const EditorContainer = span({ id: 'editor-container' })

    /**
     * Swaps the current editor.
     * @param {EditorMode|null} targetMode Target mode, or null to toggle modes.
     */
    const switchEditor = (targetMode = null) => {
        if (currentMode) {
            currentMode.saveState()
        }

        if (targetMode !== null) {
            currentMode = targetMode
        } else if (currentMode === blockMode) {
            currentMode = lineMode
        } else {
            currentMode = blockMode
        }

        EditorContainer.replaceChildren(currentMode.EditorElement)
        localStorage.setItem('editorMode', currentMode.name)
        currentMode.loadState()
        document.dispatchEvent(new Event(historyChangeEvent))
    }

    document.addEventListener('switch-editor', () => {
        switchEditor()
    })

    // The initial editor: the URL's mode wins, then the last one used.
    const requestedMode = new URLSearchParams(window.location.search).get(
        'mode',
    )
    const previousModeName = requestedMode ?? localStorage.getItem('editorMode')
    if (previousModeName === lineMode.name) {
        switchEditor(lineMode)
    } else {
        switchEditor(blockMode)
    }

    // ---- the toolbar ---------------------------------------------------------

    const ProjectNameInput = tag(
        'input',
        {
            type: 'text',
            placeholder: 'Project name...',
            // stays in the bar with the simplified menu on
            class: 'keep-simplified',
        },
        on('change', () =>
            localStorage.setItem('projectName', ProjectNameInput.value),
        ),
    )
    const previousProjectName = localStorage.getItem('projectName')
    if (previousProjectName) {
        ProjectNameInput.value = previousProjectName
    }

    /** Shows or hides the block editor's minimap; remembered like the mode. */
    const setMinimap = (wanted) => {
        blockMode.setMinimap(wanted)
        MinimapToggle.classList.toggle('active', wanted)
        MinimapToggle.setAttribute('aria-pressed', String(wanted))
        localStorage.setItem('minimap', wanted ? 'on' : 'off')
    }
    const MinimapToggle = button(
        'Minimap',
        { type: 'button', 'aria-pressed': 'false' },
        on('click', () =>
            setMinimap(MinimapToggle.getAttribute('aria-pressed') !== 'true'),
        ),
    )
    setMinimap(localStorage.getItem('minimap') === 'on')
    // the simplified menu's View > Minimap
    document.addEventListener(toggleMinimapEvent, () =>
        setMinimap(MinimapToggle.getAttribute('aria-pressed') !== 'true'),
    )

    // Undo and redo, for the editor on screen: what Ctrl+Z and Ctrl+Y do,
    // within reach on a touch screen. Each is off while there is nothing
    // to take back or bring back.
    const historyButton = (label, symbol, act) =>
        button(
            {
                type: 'button',
                // (in the bar with the simplified menu on too)
                class: 'history-button keep-simplified',
                'aria-label': label,
                title: label,
                disabled: true,
            },
            tag('span', { 'aria-hidden': 'true' }, symbol),
            // the word shows where there is room: in the phone's menu
            tag('span', { class: 'history-label', 'aria-hidden': 'true' }, label),
            on('click', () => {
                act(currentMode.history)
                updateHistoryButtons()
            }),
        )
    const UndoButton = historyButton('Undo', '↶', (history) => history.undo())
    const RedoButton = historyButton('Redo', '↷', (history) => history.redo())
    const updateHistoryButtons = () => {
        UndoButton.disabled = !currentMode?.history.canUndo()
        RedoButton.disabled = !currentMode?.history.canRedo()
    }
    document.addEventListener(historyChangeEvent, updateHistoryButtons)

    const exportProject = async () => {
        if (await ensureProjectName(ProjectNameInput)) {
            currentMode.saveCode(ProjectNameInput)
        }
    }
    const importProject = () => currentMode.loadCode(ProjectNameInput)

    const BrainButton = buildBrainButton({
        getBlockers: () => currentMode?.getSendBlockers?.() ?? [],
        getProjectName: () => ProjectNameInput.value,
        getProjectFiles: (projectName) =>
            currentMode.getProjectFiles(projectName),
    })
    BrainButton.classList.add('keep-simplified')

    // With the simplified menu on, Export, Import and Switch Editor go
    // behind one File button that opens a ring (radialMenu.js).
    const FileButton = button(
        { type: 'button', class: 'file-button keep-simplified' },
        'File',
        on('click', () =>
            openRingMenu(FileButton, [
                {
                    icon: 'save',
                    label: 'Save',
                    colour: '#34B27D',
                    act: exportProject,
                },
                {
                    icon: 'open',
                    label: 'Open',
                    colour: '#4C7FD9',
                    act: importProject,
                },
                {
                    icon: 'code',
                    label: currentMode === blockMode ? 'Python' : 'Blocks',
                    colour: '#8B5CF6',
                    act: () => switchEditor(),
                },
            ]),
        ),
    )

    const Toolbar = tag(
        'tool-bar',
        ProjectNameInput,
        FileButton,
        UndoButton,
        RedoButton,
        BrainButton,
        button('Export', on('click', exportProject)),
        button('Import', on('click', importProject)),
        MinimapToggle,
        button(
            'Switch Editor',
            on('click', () => switchEditor()),
        ),
    )

    // ---- the simplified menu -------------------------------------------------

    // On, it hides the toolbox and its blocks (a click on the canvas opens
    // a round menu instead: mods/radialMenu.js), every button on the
    // canvas, the drawers, and the whole top bar but this switch, so it
    // can be turned off again (styles.css, body.simplified). Remembered
    // like the minimap.
    const setSimplified = (wanted) => {
        document.body.classList.toggle('simplified', wanted)
        SimplifiedToggle.setAttribute('aria-checked', String(wanted))
        localStorage.setItem('simplified', wanted ? 'on' : 'off')
        // Blockly measures the canvas again on a window resize
        window.dispatchEvent(new Event('resize'))
    }
    const SimplifiedToggle = button(
        {
            type: 'button',
            role: 'switch',
            class: 'simplified-toggle',
            'aria-checked': 'false',
        },
        tag('span', { class: 'simplified-toggle-track', 'aria-hidden': 'true' }),
        tag('span', 'Simplified Menu'),
        on('click', () =>
            setSimplified(
                SimplifiedToggle.getAttribute('aria-checked') !== 'true',
            ),
        ),
    )
    setSimplified(localStorage.getItem('simplified') === 'on')

    // ---- the page ------------------------------------------------------------

    // One bar: the brand, then the toolbar, then the copyright. The
    // cheatsheet is reached through its drawer, so there are no links.
    const Header = header(
        buildSiteNav({
            tagline: 'Code Editor',
            controls: [Toolbar],
            pinned: [SimplifiedToggle],
        }),
    )
    watchHeaderHeight(Header)
    watchPhoneLayout()

    const CheatSheetDrawer = createCheatSheetDrawer(
        () =>
            buildCheatSheetContent({
                showPrint: false,
                showOpenFullCheatSheet: true,
            }),
        {
            blockLookup: cheatSheetBlockElementNumbers(),
        },
    )

    // the editor fills the window; the page itself never scrolls
    document.body.classList.add('editor')

    return [Header, EditorContainer, CheatSheetDrawer]
}
