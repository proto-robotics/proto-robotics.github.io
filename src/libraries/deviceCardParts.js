/*
 * Parts a device kind's card is made of (its `card` in a library): a
 * choice (drawn as the blocks' dropdowns) and a number box that call back
 * with the new value. The card
 * itself (name, remove and help buttons) is mods/deviceCard.js.
 */

import { on, tag } from 'ellipsi'

/** The open choice list, if any (one at a time). */
let openList = null

const closeList = () => {
    openList?.close()
}

/**
 * A choice of these, drawn as the blocks' dropdowns are (a field that
 * opens a bubble of buttons in the block colour, as Blockly's grid
 * dropdowns on the canvas): a button that shows the choice and opens the
 * list below it. Mark it `aria-invalid` for a blank or missing choice.
 * @param {Array<[string, string]>} choices [label, value] pairs.
 * @param {string} value The chosen value.
 * @param {(value: string) => void} onPick
 * @param {string} label What the choice is for, for assistive tech.
 * @returns {HTMLButtonElement}
 */
export const select = (choices, value, onPick, label) => {
    let current = value
    const textOf = (choice) => choices.find(([, each]) => each === choice)?.[0] ?? choice ?? ''
    const Text = tag('span', { class: 'device-dropdown__text' }, textOf(current))
    const Field = tag(
        'button',
        {
            type: 'button',
            class: 'device-dropdown',
            'aria-label': label,
            'aria-haspopup': 'listbox',
            'aria-expanded': 'false',
        },
        Text,
        tag('span', { class: 'device-dropdown__arrow', 'aria-hidden': 'true' }, '▾'),
    )

    const open = () => {
        if (openList?.field === Field) {
            closeList()
            return
        }
        closeList()
        const List = tag('div', { class: 'device-dropdown__list', role: 'listbox', 'aria-label': label })
        const Buttons = choices.map(([text, choice]) =>
            tag(
                'button',
                {
                    type: 'button',
                    role: 'option',
                    class: 'device-dropdown__choice',
                    'aria-selected': String(choice === current),
                },
                text || ' ',
                on('click', () => {
                    closeList()
                    if (choice === current) return
                    current = choice
                    Text.textContent = textOf(choice)
                    onPick(choice)
                }),
            ),
        )
        List.append(...Buttons)
        // in the dialog it is in (a modal dialog is above the rest of the page)
        ;(Field.closest('dialog') ?? document.body).append(List)
        // under the field, its pointer at the field's middle, kept on screen
        const field = Field.getBoundingClientRect()
        const list = List.getBoundingClientRect()
        const left = Math.min(Math.max(8, field.left + field.width / 2 - list.width / 2), innerWidth - list.width - 8)
        const below = field.bottom + 10 + list.height < innerHeight - 8
        List.style.left = `${left}px`
        List.style.top = below ? `${field.bottom + 10}px` : `${field.top - 10 - list.height}px`
        List.classList.toggle('is-above', !below)
        List.style.setProperty('--pointer', `${field.left + field.width / 2 - left}px`)
        Field.setAttribute('aria-expanded', 'true')

        const onPress = (event) => {
            if (!List.contains(event.target) && !Field.contains(event.target)) closeList()
        }
        const onKey = (event) => {
            if (event.key === 'Escape') {
                // (the list, not the dialog under it)
                event.preventDefault()
                event.stopPropagation()
                closeList()
                Field.focus()
            } else if (['ArrowDown', 'ArrowRight', 'ArrowUp', 'ArrowLeft'].includes(event.key)) {
                event.preventDefault()
                const at = Buttons.indexOf(document.activeElement)
                const step = event.key === 'ArrowDown' || event.key === 'ArrowRight' ? 1 : -1
                Buttons[(at + step + Buttons.length) % Buttons.length].focus()
            }
        }
        document.addEventListener('pointerdown', onPress, true)
        document.addEventListener('keydown', onKey, true)
        addEventListener('resize', closeList)
        openList = {
            field: Field,
            close: () => {
                document.removeEventListener('pointerdown', onPress, true)
                document.removeEventListener('keydown', onKey, true)
                removeEventListener('resize', closeList)
                List.remove()
                Field.setAttribute('aria-expanded', 'false')
                openList = null
            },
        }
        ;(Buttons.find((Choice) => Choice.getAttribute('aria-selected') === 'true') ?? Buttons[0])?.focus()
    }
    Field.addEventListener('click', open)
    return Field
}

/**
 * A box for a number, taken when the learner leaves it.
 * @param {string} value
 * @param {(value: string) => void} onPick
 * @param {string} label
 * @returns {HTMLInputElement}
 */
export const numberBox = (value, onPick, label) => {
    const element = tag('input', {
        type: 'number',
        step: 'any',
        value,
        'aria-label': label,
        class: 'toolbox-device-number',
    })
    element.addEventListener('change', () => onPick(element.value))
    return element
}
