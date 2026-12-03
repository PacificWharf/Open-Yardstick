// Pointer events support the same reorder gesture with a mouse, pen, or touch.
export const enableComparisonDrag = (handle, item, move) => {
    let drag = null
    const clearMarkers = () => {
        for (const sibling of item.parentElement?.children ?? [])
            sibling.classList.remove('drop-before', 'drop-after')
    }
    const preview = () => {
        const siblings = [...item.parentElement.children].filter((node) => node !== item)
        drag.destination = siblings.filter((node) => {
            const rect = node.getBoundingClientRect()
            return drag.y > rect.top + rect.height / 2
        }).length
        clearMarkers()
        if (siblings[drag.destination]) siblings[drag.destination].classList.add('drop-before')
        else siblings.at(-1)?.classList.add('drop-after')
        item.style.transform = `translateY(${drag.y - drag.startY + window.scrollY - drag.scrollY}px)`
    }
    const scroll = () => {
        if (!drag) return
        const edge = 64
        let delta = 0
        if (drag.y < edge) delta = -Math.min(14, (edge - drag.y) / 4)
        else if (drag.y > window.innerHeight - edge)
            delta = Math.min(14, (drag.y - window.innerHeight + edge) / 4)
        if (delta) window.scrollBy(0, delta)
        preview()
        drag.frame = requestAnimationFrame(scroll)
    }
    const finish = (commit) => {
        if (!drag) return
        const { pointerId, destination, frame } = drag
        drag = null
        cancelAnimationFrame(frame)
        clearMarkers()
        item.classList.remove('is-dragging')
        item.style.transform = ''
        if (item.hasPointerCapture(pointerId)) item.releasePointerCapture(pointerId)
        if (commit) move(destination)
    }
    item.addEventListener('pointerdown', (event) => {
        if (event.target.closest('.comparison-order-remove')) return
        if (!event.isPrimary || event.button !== 0 || drag) return
        event.preventDefault()
        handle.focus()
        drag = {
            pointerId: event.pointerId,
            startY: event.clientY,
            y: event.clientY,
            scrollY: window.scrollY,
            destination: [...item.parentElement.children].indexOf(item)
        }
        item.setPointerCapture(event.pointerId)
        item.classList.add('is-dragging')
        drag.frame = requestAnimationFrame(scroll)
    })
    item.addEventListener('pointermove', (event) => {
        if (!drag || event.pointerId !== drag.pointerId) return
        drag.y = event.clientY
        preview()
    })
    item.addEventListener('pointerup', (event) => {
        if (!drag || event.pointerId !== drag.pointerId) return
        drag.y = event.clientY
        preview()
        finish(true)
    })
    item.addEventListener('pointercancel', () => finish(false))
    item.addEventListener('lostpointercapture', () => finish(false))
    handle.addEventListener('blur', () => finish(false))
    handle.addEventListener('keydown', (event) => {
        if (event.key === 'Escape') {
            finish(false)
            return
        }
        if (drag) return
        const siblings = [...item.parentElement.children]
        const index = siblings.indexOf(item)
        const destinations = {
            ArrowUp: Math.max(0, index - 1),
            ArrowDown: Math.min(siblings.length - 1, index + 1),
            Home: 0,
            End: siblings.length - 1
        }
        if (!Object.hasOwn(destinations, event.key)) return
        event.preventDefault()
        move(destinations[event.key])
    })
}
