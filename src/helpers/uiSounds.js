/*
 * The menus' sounds (the simplified menu's rings and panel, the top bar,
 * the Devices dialog), beside Blockly's own click, disconnect and delete.
 * Kenney's Interface Sounds (www.kenney.nl, CC0), as small mono WAVs at one
 * loudness (any browser plays them).
 *
 * The AudioContext opens on the first sound, which follows a press (a
 * browser lets a page make sound only then); each sound loads the first
 * time it is wanted, and every one starts loading on that first press.
 */

import copy from '../sounds/copy.wav'
import dialogClose from '../sounds/dialog-close.wav'
import dialogOpen from '../sounds/dialog-open.wav'
import error from '../sounds/error.wav'
import fit from '../sounds/fit.wav'
import holdStart from '../sounds/hold-start.wav'
import issue from '../sounds/issue.wav'
import menuToggle from '../sounds/menu-toggle.wav'
import panelOpen from '../sounds/panel-open.wav'
import panelSwitch from '../sounds/panel-switch.wav'
import pick from '../sounds/pick.wav'
import place from '../sounds/place.wav'
import placeholder from '../sounds/placeholder.wav'
import redo from '../sounds/redo.wav'
import remove from '../sounds/remove.wav'
import ringClose from '../sounds/ring-close.wav'
import ringOpen from '../sounds/ring-open.wav'
import selectOff from '../sounds/select-off.wav'
import selectOn from '../sounds/select-on.wav'
import selectPick from '../sounds/select-pick.wav'
import undo from '../sounds/undo.wav'
import zoomIn from '../sounds/zoom-in.wav'
import zoomOut from '../sounds/zoom-out.wav'

const FILES = {
    'copy': copy,
    'dialog-close': dialogClose,
    'dialog-open': dialogOpen,
    'error': error,
    'fit': fit,
    'hold-start': holdStart,
    'issue': issue,
    'menu-toggle': menuToggle,
    'panel-open': panelOpen,
    'panel-switch': panelSwitch,
    'pick': pick,
    'place': place,
    'placeholder': placeholder,
    'redo': redo,
    'remove': remove,
    'ring-close': ringClose,
    'ring-open': ringOpen,
    'select-off': selectOff,
    'select-on': selectOn,
    'select-pick': selectPick,
    'undo': undo,
    'zoom-in': zoomIn,
    'zoom-out': zoomOut,
}

/** How loud, under Blockly's own sounds. */
const VOLUME = 0.35

let on = true
let context = null
const loading = new Map()

/** Turns the menus' sounds on or off (off where Blockly's are, the embed). */
export const setUiSounds = (wanted) => {
    on = wanted
}

const contextFor = () => {
    if (!context) {
        const AudioContext = window.AudioContext ?? window.webkitAudioContext
        if (!AudioContext) return null
        context = new AudioContext()
    }
    if (context.state === 'suspended') context.resume().catch(() => {})
    return context
}

/** The sound, decoded, once. */
const load = (name) => {
    if (!loading.has(name)) {
        loading.set(
            name,
            fetch(FILES[name])
                .then((response) => response.arrayBuffer())
                .then((data) => new Promise((resolve, reject) => contextFor().decodeAudioData(data, resolve, reject)))
                .catch(() => null),
        )
    }
    return loading.get(name)
}

/**
 * Plays one of the menus' sounds.
 * @param {keyof typeof FILES} name
 * @param {number} [volume] Of the usual (1).
 */
export const playUiSound = (name, volume = 1) => {
    if (!on || !FILES[name]) return
    try {
        const audio = contextFor()
        if (!audio) return
        load(name).then((buffer) => {
            if (!buffer) return
            const source = audio.createBufferSource()
            source.buffer = buffer
            const gain = audio.createGain()
            gain.gain.value = VOLUME * volume
            source.connect(gain).connect(audio.destination)
            source.start()
        })
    } catch {
        // no sound here: the menus work the same without
    }
}

// the first press opens the sound and loads them all, so the first of
// each plays at once
const warmUp = () => {
    document.removeEventListener('pointerdown', warmUp, true)
    if (!on) return
    try {
        if (contextFor()) Object.keys(FILES).forEach(load)
    } catch {
        // as above
    }
}
document.addEventListener('pointerdown', warmUp, true)
