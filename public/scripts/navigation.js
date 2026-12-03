const header = document.createElement('header')
header.className = 'masthead'
const brand = document.createElement('a')
brand.className = 'brand'
brand.href = '/'
brand.setAttribute('aria-label', 'Open Yardstick home')
const mark = document.createElement('span')
mark.className = 'brand-mark'
mark.setAttribute('aria-hidden', 'true')
mark.textContent = 'OY'
const title = document.createElement('span')
title.textContent = 'OPEN YARDSTICK'
brand.append(mark, title)
const badge = document.createElement('span')
badge.className = 'local-badge'
badge.textContent = 'LOCAL WORKSPACE'

const links = [
    ['/examinations', 'Examinations'],
    ['/runs/new', 'Run setup'],
    ['/results', 'Run history'],
    ['/results/compare', 'Compare runs']
]
const navigation = document.createElement('nav')
navigation.className = 'site-navigation'
navigation.id = 'main-navigation'
navigation.setAttribute('aria-label', 'Main navigation')
for (const [href, label] of links) {
    const link = document.createElement('a')
    link.href = href
    link.textContent = label
    const current = location.pathname.replace(/\/$/, '') || '/'
    if (current === href) link.setAttribute('aria-current', 'page')
    navigation.append(link)
}
const navigationPanel = document.createElement('div')
navigationPanel.className = 'navigation-panel'
const drawerHeading = document.createElement('div')
drawerHeading.className = 'navigation-drawer-heading'
const drawerTitle = document.createElement('strong')
drawerTitle.id = 'navigation-drawer-title'
drawerTitle.textContent = 'Navigation'
const closeButton = document.createElement('button')
closeButton.type = 'button'
closeButton.className = 'secondary navigation-close'
closeButton.setAttribute('aria-label', 'Close navigation')
const closeIcon = document.createElement('span')
closeIcon.setAttribute('aria-hidden', 'true')
closeIcon.textContent = '\u00d7'
closeButton.append(closeIcon)
drawerHeading.append(drawerTitle, closeButton)
navigationPanel.append(drawerHeading, navigation)
const backdrop = document.createElement('div')
backdrop.className = 'navigation-backdrop'
backdrop.setAttribute('aria-hidden', 'true')
const menuButton = document.createElement('button')
menuButton.type = 'button'
menuButton.className = 'secondary navigation-toggle'
menuButton.setAttribute('aria-controls', navigation.id)
const icon = document.createElement('span')
icon.className = 'navigation-toggle-icon'
icon.setAttribute('aria-hidden', 'true')
for (let line = 0; line < 3; line += 1) icon.append(document.createElement('span'))
menuButton.append(icon)

const compact = window.matchMedia('(max-width: 760px)')
let menuOpen = false
const backgroundState = new Map()
const updateMenu = () => {
    const open = compact.matches && menuOpen
    const collapsed = compact.matches && !menuOpen
    menuButton.hidden = !compact.matches
    drawerHeading.hidden = !compact.matches
    navigationPanel.classList.toggle('is-open', open)
    backdrop.classList.toggle('is-open', open)
    document.body.classList.toggle('navigation-open', open)
    navigationPanel.inert = collapsed
    navigationPanel.setAttribute('aria-hidden', String(collapsed))
    if (open) {
        navigationPanel.setAttribute('role', 'dialog')
        navigationPanel.setAttribute('aria-modal', 'true')
        navigationPanel.setAttribute('aria-labelledby', drawerTitle.id)
        for (const node of [brand, menuButton, badge, ...document.querySelectorAll('main')]) {
            if (!backgroundState.has(node)) backgroundState.set(node, node.inert)
            node.inert = true
        }
    } else {
        navigationPanel.removeAttribute('role')
        navigationPanel.removeAttribute('aria-modal')
        navigationPanel.removeAttribute('aria-labelledby')
        for (const [node, wasInert] of backgroundState) node.inert = wasInert
        backgroundState.clear()
    }
    menuButton.setAttribute('aria-expanded', String(open))
    menuButton.setAttribute('aria-label', open ? 'Close navigation' : 'Open navigation')
}
const closeMenu = () => {
    const focusInside = navigationPanel.contains(document.activeElement)
    menuOpen = false
    menuButton.hidden = !compact.matches
    // Restore background interaction and focus before hiding the drawer from assistive technology.
    for (const [node, wasInert] of backgroundState) node.inert = wasInert
    if (focusInside) {
        if (compact.matches) menuButton.focus()
        else brand.focus()
    }
    updateMenu()
}
menuButton.addEventListener('click', () => {
    if (menuOpen) closeMenu()
    else {
        menuOpen = true
        updateMenu()
        closeButton.focus()
    }
})
closeButton.addEventListener('click', closeMenu)
backdrop.addEventListener('click', closeMenu)
navigationPanel.addEventListener('keydown', (event) => {
    if (!compact.matches || !menuOpen) return
    if (event.key === 'Escape') {
        event.preventDefault()
        closeMenu()
    } else if (event.key === 'Tab') {
        const first = closeButton
        const last = navigation.lastElementChild
        if (event.shiftKey && document.activeElement === first) {
            event.preventDefault()
            last.focus()
        } else if (!event.shiftKey && document.activeElement === last) {
            event.preventDefault()
            first.focus()
        }
    }
})
navigation.addEventListener('click', (event) => {
    if (event.target.closest('a')) closeMenu()
})
compact.addEventListener('change', () => {
    const focusOnButton = document.activeElement === menuButton
    closeMenu()
    if (!compact.matches && focusOnButton) brand.focus()
})
window.addEventListener('pageshow', closeMenu)
updateMenu()
header.append(brand, menuButton, backdrop, navigationPanel, badge)
document.body.prepend(header)
