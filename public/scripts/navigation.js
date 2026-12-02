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
header.append(brand, badge)

const links = [
    ['/examinations', 'Examinations'],
    ['/runs/new', 'Run setup'],
    ['/results', 'Session runs']
]
const navigation = document.createElement('nav')
navigation.className = 'site-navigation'
navigation.setAttribute('aria-label', 'Main navigation')
for (const [href, label] of links) {
    const link = document.createElement('a')
    link.href = href
    link.textContent = label
    const current = location.pathname.replace(/\/$/, '') || '/'
    if (current === href) link.setAttribute('aria-current', 'page')
    navigation.append(link)
}
document.body.prepend(header, navigation)
