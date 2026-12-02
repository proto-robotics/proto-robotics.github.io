/*
 * The block cap (`maxBlocks`, see editorParamsHelper.js): a "blocks left"
 * pill over the canvas, and a backstop for the cap itself. Blockly greys
 * out the flyout once the cap is reached, but a paste, an undo, or a loaded
 * save can still push the count over; then the newest blocks go, one at a
 * time, until the count fits, and the pill flashes so the learner sees why.
 */

import { ComponentManager, Events } from 'blockly'
import { tag } from 'ellipsi'

/** The id of the pill's place-keeper among a workspace's components. */
const PLACER_ID = 'protoBlockCapacity'

/**
 * Creates the capacity pill and its backstop for a capped workspace.
 *
 * Over the canvas (the default), the pill is centred on the part of the
 * canvas left free by the toolbox and its open flyout, and sits under them
 * in the phone layout: it is kept there by a component the workspace
 * positions on every resize, as it does its zoom controls. (It used to be
 * centred on the whole canvas, toolbox and flyout included, which put it
 * on the first block of a program.) In the lesson chrome it is grey text
 * in the toolbar instead ("1 block left").
 * @param {object} blocklyInstance Value returned by createBlocklyInstance.
 * @param {number|undefined} maxBlocks The cap; nothing is created without one.
 * @param {object} [options]
 * @param {boolean} [options.inToolbar=false] Text for the toolbar, not a pill.
 * @returns {{
 *   element: HTMLElement,
 *   update: () => void,
 *   onEvent: (event: object) => void,
 * }|null} The pill, a refresh of its text, and a feed for workspace events.
 */
export const createBlockCapacity = (
    blocklyInstance,
    maxBlocks,
    { inToolbar = false } = {},
) => {
    if (!maxBlocks) {
        return null
    }

    const element = tag('div', {
        id: 'block-capacity',
        class: inToolbar ? 'in-toolbar' : 'on-canvas',
        role: 'status',
    })

    /**
     * Centres the pill on the free part of the canvas.
     * @param {object} [metrics] The workspace's UI metrics, when it is
     *     positioning its components.
     */
    const place = (metrics) => {
        const workspace = blocklyInstance.workspace
        if (inToolbar || !workspace) {
            return
        }
        const ui = metrics ?? workspace.getMetricsManager().getUiMetrics()
        const { absoluteMetrics, viewMetrics } = ui
        element.style.setProperty('--free-left', `${absoluteMetrics.left}px`)
        element.style.setProperty('--free-top', `${absoluteMetrics.top}px`)
        element.style.setProperty('--free-width', `${viewMetrics.width}px`)
    }

    /** Has the workspace place the pill whenever it lays itself out. */
    const watchLayout = () => {
        const workspace = blocklyInstance.workspace
        const components = workspace?.getComponentManager?.()
        if (inToolbar || !components || components.getComponent(PLACER_ID)) {
            return
        }
        components.addComponent({
            component: {
                id: PLACER_ID,
                position: (metrics) => place(metrics),
                getBoundingRectangle: () => null,
            },
            weight: 0,
            capabilities: [ComponentManager.Capability.POSITIONABLE],
        })
        place()
    }

    /** @type {Map<string, number>} Block id to the order it was created in. */
    const createdOrder = new Map()
    let createdSequence = 0
    let enforceQueued = false

    /** Refreshes the pill's text from the workspace. */
    const update = () => {
        const workspace = blocklyInstance.workspace
        if (!workspace) {
            return
        }
        watchLayout()
        const left = Math.max(0, workspace.remainingCapacity())
        const blocks = `block${left === 1 ? '' : 's'}`
        element.textContent = inToolbar
            ? `${left} ${blocks} left`
            : `You have ${left} ${blocks} left.`
        element.classList.toggle('full', left === 0)
    }

    /** Removes the newest blocks until the count fits the cap. */
    const enforce = () => {
        const workspace = blocklyInstance.workspace
        if (!workspace || workspace.remainingCapacity() >= 0) {
            return
        }
        let removed = false
        while (workspace.remainingCapacity() < 0) {
            const newest = workspace
                .getAllBlocks(false)
                .filter((block) => !block.isShadow())
                .sort(
                    (a, b) =>
                        (createdOrder.get(b.id) ?? 0) -
                        (createdOrder.get(a.id) ?? 0),
                )[0]
            if (!newest) {
                break
            }
            newest.dispose(true)
            removed = true
        }
        if (removed) {
            element.classList.remove('over')
            void element.offsetWidth // restarts the flash
            element.classList.add('over')
        }
    }

    /**
     * Records when blocks are created and queues the backstop. Blockly
     * delivers its events in batches, so the backstop runs one tick after
     * the batch: by then every block in it has been recorded and the newest
     * really is the newest.
     * @param {object} event A workspace change event.
     */
    const onEvent = (event) => {
        if (event.type === Events.BLOCK_CREATE) {
            for (const id of event.ids ?? [event.blockId]) {
                createdOrder.set(id, ++createdSequence)
            }
            if (!enforceQueued) {
                enforceQueued = true
                setTimeout(() => {
                    enforceQueued = false
                    if (!blocklyInstance.workspace?.isDragging()) {
                        enforce()
                    }
                })
            }
        } else if (event.type === Events.BLOCK_DELETE) {
            for (const id of event.ids ?? [event.blockId]) {
                createdOrder.delete(id)
            }
        }
    }

    return { element, update, onEvent }
}
