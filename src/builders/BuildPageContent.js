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
import { keepDrawerTabsApart } from '../helpers/drawerTabsHelper'
import {
    isPhoneLayout,
    onPhoneLayoutChange,
    watchPhoneLayout,
} from '../helpers/phoneLayoutHelper'
import { ensureProjectName } from '../helpers/popUpHelper'
import { toggleMinimapEvent } from '../mods/radialMenu'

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
    // The round menus (mods/radialMenu.js) are this page's menus: the
    // toolbox and the canvas buttons they stand in for are hidden
    // (styles.css, body.simplified). Two places keep the toolbox: the
    // phone layout, which the round menus were not made for (its toolbar
    // is behind a menu button they would hide), and a host page of the
    // editor's library (lib.js), which never has the class.
    const setMenus = (phone) => {
        document.body.classList.toggle('simplified', !phone)
        // Blockly measures the canvas again on a window resize
        window.dispatchEvent(new Event('resize'))
    }
    setMenus(isPhoneLayout())
    onPhoneLayoutChange(setMenus)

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
        { type: 'text', placeholder: 'Project name...' },
        on('change', () =>
            localStorage.setItem('projectName', ProjectNameInput.value),
        ),
    )
    const previousProjectName = localStorage.getItem('projectName')
    if (previousProjectName) {
        ProjectNameInput.value = previousProjectName
    }

    /** Shows or hides the block editor's minimap; remembered like the mode. */
    let minimapShown = localStorage.getItem('minimap') === 'on'
    const setMinimap = (wanted) => {
        minimapShown = wanted
        blockMode.setMinimap(wanted)
        localStorage.setItem('minimap', wanted ? 'on' : 'off')
    }
    setMinimap(minimapShown)
    // the View ring's Minimap (mods/radialMenu.js)
    document.addEventListener(toggleMinimapEvent, () => setMinimap(!minimapShown))

    // Undo and redo, for the editor on screen: what Ctrl+Z and Ctrl+Y do,
    // within reach on a touch screen. Each is off while there is nothing
    // to take back or bring back.
    const historyButton = (label, symbol, act) =>
        button(
            {
                type: 'button',
                class: 'history-button',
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
        getIssues: () => currentMode?.getSendIssues?.() ?? [],
        openIssues: () => currentMode?.openIssues?.(),
        getProjectName: () => ProjectNameInput.value,
        getProjectFiles: (projectName) =>
            currentMode.getProjectFiles(projectName),
    })

    // Import, then Export, after Send to Brain
    const ImportButton = button(
        { type: 'button' },
        'Import',
        on('click', importProject),
    )
    const ExportButton = button(
        { type: 'button' },
        'Export',
        on('click', exportProject),
    )

    const Toolbar = tag(
        'tool-bar',
        ProjectNameInput,
        UndoButton,
        RedoButton,
        BrainButton,
        ImportButton,
        ExportButton,
        button(
            { type: 'button' },
            'Switch Editor',
            on('click', () => switchEditor()),
        ),
    )

    // ---- the page ------------------------------------------------------------

    // One bar: the brand, then the toolbar, then the copyright. The
    // cheatsheet is reached through its drawer, so there are no links.
    const Header = header(
        buildSiteNav({
            tagline: 'Code Editor',
            controls: [Toolbar],
        }),
    )
    watchHeaderHeight(Header)
    watchPhoneLayout()

    const CheatSheetDrawer = createCheatSheetDrawer(
        () =>
            buildCheatSheetContent({
                showPrint: false,
                // the category tabs down the drawer's left edge
                tabsAside: true,
                showOpenFullCheatSheet: true,
            }),
        {
            blockLookup: cheatSheetBlockElementNumbers(),
        },
    )

    // the editor fills the window; the page itself never scrolls
    document.body.classList.add('editor')
    // the Cheatsheet, Code and Issues tabs never lie on each other
    keepDrawerTabsApart()

    return [Header, EditorContainer, CheatSheetDrawer]
}
