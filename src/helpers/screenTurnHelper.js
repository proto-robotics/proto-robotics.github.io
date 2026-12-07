/*
 * Which ways the app's screen may turn. The app stays landscape; the
 * Python editor with the simplified menu on may also turn to portrait.
 * Outside the app (a browser) this does nothing.
 */
import { Capacitor, registerPlugin } from '@capacitor/core'

const ScreenTurn = registerPlugin('ScreenTurn')
let allowed = null

/** Lets the screen turn to portrait too (true) or keeps it landscape (false). */
export const allowPortrait = (portrait) => {
    if (portrait === allowed || !Capacitor.isPluginAvailable('ScreenTurn')) return
    allowed = portrait
    ScreenTurn.set({ portrait }).catch(() => {})
}
