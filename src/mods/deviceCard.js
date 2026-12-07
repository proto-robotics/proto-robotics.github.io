/*
 * One device's card: its name, then what it is, with a remove button (an X)
 * at the end of it. Help is the Devices pop-up's, a button per kind of
 * device (devicesDialog.js); a card on a host's page can still have one. The middle comes from its kind (its library's `card`): a
 * drive motor's "is a drive motor on port [0] in direction [clockwise]", a
 * drivetrain's motors a line each. The Devices pop-up (devicesDialog.js)
 * draws one per device; the library build (src/lib.js, mountDeviceCard)
 * puts one on a host's page on its own, so a lesson shows the real thing.
 */

import { button, div, on, tag } from 'ellipsi'

import { helpIcon } from '../assets'
import { cleanName, deviceKinds } from '../helpers/devicesHelper'

/**
 * Builds a device's card.
 * @param {{kind: string, name: string}} device With the kind's fields.
 * @param {object} [handlers] Leave one out and its control is not drawn.
 * @param {(patch: object) => void} [handlers.onChange] A field changed: the
 *     new value of it, or a name (cleaned) with `renamedFrom`.
 * @param {() => void} [handlers.onRemove] The remove button was pressed.
 * @param {() => void} [handlers.onHelp] The help button was pressed.
 * @param {object} [context]
 * @param {object[]} [context.devices] The program's devices, for a kind made
 *     from others (a drivetrain picks its motors from them).
 * @param {boolean} [context.confirmRemove=false] The remove button sits in
 *     the card's top right corner, away from the name, and asks first: the
 *     card shows "Remove fan?" with Remove and Keep (the lesson chrome).
 *     Otherwise it is beside the name and removes at once, as before.
 * @returns {HTMLElement}
 */
export const deviceCard = (
    device,
    { onChange, onRemove, onHelp } = {},
    { devices = [], confirmRemove = false } = {},
) => {
    const kind = deviceKinds[device.kind]
    const change = onChange ?? (() => {})

    const NameInput = tag('input', {
        type: 'text',
        value: device.name,
        placeholder: 'name',
        'aria-label': 'Device name',
        autocomplete: 'off',
        autocorrect: 'off',
        autocapitalize: 'off',
        spellcheck: 'false',
    })
    NameInput.readOnly = !onChange
    // a device with no name is an error (blockLinter.js)
    if (!device.name) {
        NameInput.setAttribute('aria-invalid', 'true')
    }
    // the name is taken when typing stops, not on every keystroke; Return
    // takes it too (the Devices pop-up also takes it when it closes)
    NameInput.addEventListener('keydown', (event) => {
        if (event.key === 'Enter') {
            event.preventDefault()
            NameInput.dispatchEvent(new Event('change'))
        }
    })
    NameInput.addEventListener('change', () => {
        const name = cleanName(NameInput.value)
        if (name !== device.name) {
            change({ name, renamedFrom: device.name })
        } else {
            NameInput.value = name
        }
    })

    const fields = kind.card(device, change, { devices })
    for (const field of fields) {
        const controls = field.matches?.('select, input, button')
            ? [field]
            : [...(field.querySelectorAll?.('select, input, button') ?? [])]
        for (const control of controls) {
            // a dropdown is a button now (deviceCardParts.js select): read-only, it still shows its choice
            if (control.tagName === 'BUTTON' && !control.classList.contains('device-dropdown')) {
                control.hidden = !onChange
            } else {
                control.disabled = !onChange
            }
        }
    }

    const what = device.name || kind.label
    const RemoveButton =
        onRemove &&
        button(
            '×',
            {
                type: 'button',
                class: `toolbox-device-remove${confirmRemove ? ' in-corner' : ''}`,
                'aria-label': `Remove ${what}`,
                title: 'Remove',
            },
            on('click', () => (confirmRemove ? askToRemove() : onRemove())),
        )

    // "Remove fan?" over the card, with Remove and Keep
    let Ask = null
    const askToRemove = () => {
        if (Ask) {
            return
        }
        const KeepButton = button(
            { type: 'button', class: 'toolbox-device-keep' },
            'Keep',
            on('click', () => {
                Ask.remove()
                Ask = null
                RemoveButton.hidden = false
                RemoveButton.focus()
            }),
        )
        Ask = div(
            {
                class: 'toolbox-device-ask',
                role: 'alertdialog',
                'aria-label': `Remove ${what}?`,
            },
            tag('p', `Remove ${what}?`),
            div(
                { class: 'toolbox-device-ask-buttons' },
                button(
                    { type: 'button', class: 'toolbox-device-confirm' },
                    'Remove',
                    on('click', () => onRemove()),
                ),
                KeepButton,
            ),
        )
        Card.append(Ask)
        RemoveButton.hidden = true
        KeepButton.focus()
    }

    const Card = div(
        {
            class: `toolbox-device${confirmRemove ? ' remove-in-corner' : ''}`,
            role: 'listitem',
        },
        div({ class: 'toolbox-device-head' }, NameInput),
        div(
            { class: 'toolbox-device-fields' },
            ...fields,
            // remove, at the end of what it is (bottom right), unless it
            // asks first (then it is in the card's corner)
            confirmRemove ? null : RemoveButton,
            onHelp &&
                button(
                    {
                        type: 'button',
                        class: 'toolbox-device-help',
                        title: 'Help',
                        'aria-label': `Help with ${kind.label}s`,
                    },
                    tag('img', { src: helpIcon, alt: '' }),
                    on('click', onHelp),
                ),
        ),
        confirmRemove ? RemoveButton : null,
    )
    return Card
}
