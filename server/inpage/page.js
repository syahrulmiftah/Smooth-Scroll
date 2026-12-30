// Runs inside the page being recorded. Plain JS: it is injected as text.
;(() => {
  if (window.__ws) return
  const ws = (window.__ws = {})
  /** Section rules use a normal screen height, whatever shape is being recorded. */
  const REF = 810
  const SKIP = new Set(['SCRIPT', 'STYLE', 'LINK', 'META', 'TEMPLATE', 'NOSCRIPT', 'DIALOG', 'BR', 'HR', 'IFRAME'])
  const SEMANTIC = new Set(['SECTION', 'ARTICLE', 'FOOTER'])
  const BANNER = /cookie|consent|gdpr|onetrust|popup|modal|toast|intercom|chat-?widget/i

  /* -------------------------------------------------------------- scrolling */

  const doc = () => document.scrollingElement || document.documentElement

  ws.findScroller = () => {
    const d = doc()
    const locked = [document.documentElement, document.body].some((e) => e && getComputedStyle(e).overflowY === 'hidden')
    if (d.scrollHeight - innerHeight > 60 && !locked) return (ws.scroller = d)
    let best = null
    for (const el of document.querySelectorAll('body, body *')) {
      const room = el.scrollHeight - el.clientHeight
      if (room < 60 || el.clientHeight < innerHeight * 0.6 || el.clientWidth < innerWidth * 0.6) continue
      if (!/auto|scroll|overlay/.test(getComputedStyle(el).overflowY)) continue
      if (!best || room > best.scrollHeight - best.clientHeight) best = el
    }
    return (ws.scroller = best || d)
  }
  const scroller = () => (ws.scroller && ws.scroller.isConnected ? ws.scroller : ws.findScroller())
  ws.y = () => scroller().scrollTop
  ws.max = () => {
    const s = scroller()
    return Math.max(0, s.scrollHeight - (s === doc() ? innerHeight : s.clientHeight))
  }
  ws.pageHeight = () => ws.max() + innerHeight
  ws.scrollTo = (y) => {
    if (cleaning) sweep()
    scroller().scrollTo({ top: y, behavior: 'instant' })
  }
  /** Read from outside while scout() is busy. */
  ws.progress = { phase: 'opening', progress: 1, found: 0 }

  /* ------------------------------------------- cookie banners, chat bubbles */

  const KNOWN = [
    '#onetrust-consent-sdk', '#CybotCookiebotDialog', '#CybotCookiebotDialogBodyUnderlay', '#cookiebanner', '#usercentrics-root', '#usercentrics-cmp-ui',
    '#didomi-host', '#qc-cmp2-container', '.qc-cmp2-container', '#truste-consent-track', '#iubenda-cs-banner', '.cky-consent-container', '.cky-overlay',
    '#cookie-law-info-bar', '.cc-window.cc-banner', '#cmplz-cookiebanner-container', '.osano-cm-window', '#hs-eu-cookie-confirmation',
    '[id^=sp_message_container]', '.fc-consent-root', '#klaro .cookie-modal', '#shopify-pc__banner', '#cc-main', '#axeptio_overlay', '#transcend-consent-manager',
    '#intercom-container', '.intercom-lightweight-app', '#hubspot-messages-iframe-container', '#crisp-chatbox', '.crisp-client', '#drift-frame-controller', '#drift-widget',
    '#launcher[title]', 'iframe#webWidget', '#chat-widget-container', '#tidio-chat', '#fc_frame', '#gorgias-chat-container', '.zsiq_floatmain', '#olark-wrapper',
  ].join(',')
  const COOKIE = /cookie|consent|gdpr|ccpa/i
  const COOKIE_TEXT = /\bcookie|\bgdpr/i
  const ANSWER = /accept|agree|allow|got it|\bok(ay)?\b|reject|decline|understand|akzept|zustimm|ablehn|accepte|refuse|acept|rechaz|accett|rifiut|aceit|accepteer|weiger|setuju|terima|同意|接受|동의|принять/i
  const CHAT = /intercom|crisp-|drift-|zendesk|zopim|tawk|tidio|livechat|live-chat|freshchat|olark|gorgias|chat-?(widget|bubble|button|launcher|icon|box)|whatsapp|messenger/i
  let cleaning = false
  let dirty = false
  let calls = 0
  const named = (el) => [el.id, el.getAttribute('class'), el.getAttribute('aria-label'), el.getAttribute('title'), el.getAttribute('name')].join(' ')
  const answers = (el) => [...el.querySelectorAll('button,a,[role=button],input[type=button],input[type=submit]')].slice(0, 40).some((b) => ANSWER.test(b.textContent || b.value || ''))
  /** Holds real content, so it is never hidden, whatever it is called. */
  const isContent = (el) => el === document.body || el === document.documentElement || !!el.querySelector('main,h1,article') || el.matches('main,article,header,footer,nav')

  const nuisance = (el) => {
    const name = named(el)
    const cookie = COOKIE.test(name)
    const chat = !cookie && CHAT.test(name)
    const pos = getComputedStyle(el).position
    const floats = pos === 'fixed' || pos === 'sticky' || el.matches('dialog[open],[role=dialog],[role=alertdialog]')
    if (!floats && !cookie) return ''
    const r = el.getBoundingClientRect()
    if (!r.width || !r.height || isContent(el)) return ''
    if (chat) return floats && r.width < innerWidth * 0.95 && r.bottom > innerHeight * 0.5 && r.height < innerHeight * 0.95 ? 'chat' : ''
    if (el.tagName === 'IFRAME') return cookie ? 'cookie' : ''
    const text = el.textContent || ''
    if (text.length > 6000 || !(cookie || COOKIE_TEXT.test(text)) || !answers(el)) return ''
    return floats || r.height < 600 ? 'cookie' : ''
  }
  let unlocked = false
  const hide = (el, kind) => {
    el.setAttribute('data-ws-hidden', kind)
    if (kind !== 'cookie') return
    // The dimmed layer behind it, and the lock that keeps the page from scrolling.
    for (const b of document.querySelectorAll('body > *, body > * > *')) {
      if (b.hasAttribute('data-ws-hidden') || b.textContent.trim() || getComputedStyle(b).position !== 'fixed' || b.querySelector('img,video,canvas,svg')) continue
      if (/overlay|backdrop|mask|dim|underlay/i.test(named(b)) && b.offsetHeight >= innerHeight * 0.95) b.setAttribute('data-ws-hidden', 'dim')
    }
    unlock()
  }
  const unlock = () => {
    if (unlocked || !document.body) return
    const held = [document.documentElement, document.body].some((e) => getComputedStyle(e).overflowY === 'hidden' || getComputedStyle(e).position === 'fixed')
    if (!held || Math.max(document.body.scrollHeight, doc().scrollHeight) < innerHeight + 60) return
    unlocked = true
    document.documentElement.setAttribute('data-ws-unlocked', '')
    ws.scroller = null
  }
  const check = (el) => {
    if (!(el instanceof HTMLElement) || el.closest('[data-ws-hidden]')) return
    const kind = nuisance(el)
    if (kind) hide(el, kind)
  }
  const sweep = () => {
    if (!dirty || calls++ % 10 || !document.body) return
    dirty = false
    if (document.querySelector(KNOWN)) unlock()
    for (const el of document.querySelectorAll('body *')) if (!SKIP.has(el.tagName) || el.tagName === 'IFRAME' || el.tagName === 'DIALOG') check(el)
  }
  ws.clean = () => {
    cleaning = dirty = true
    const style = () => {
      if (!document.documentElement || document.getElementById('__ws_clean')) return
      const st = document.createElement('style')
      st.id = '__ws_clean'
      st.textContent = KNOWN + ',[data-ws-hidden]{display:none!important}' +
        'html[data-ws-unlocked],html[data-ws-unlocked]>body{overflow:visible!important;position:static!important;height:auto!important}'
      ;(document.head || document.documentElement).append(st)
    }
    new MutationObserver((list) => {
      style()
      dirty = true
      // New boxes are looked at before they are ever drawn.
      for (const m of list) for (const n of m.addedNodes) if (n.nodeType === 1 && document.body && document.body.contains(n)) { check(n); if (n.children.length < 30) for (const k of n.children) check(k) }
    }).observe(document, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style', 'open', 'hidden'] })
    style()
  }
  ws.sweepNow = () => { if (cleaning) { dirty = true; calls = 0; sweep() } }

  /** Nothing on the page may pull the frame off its stop. */
  ws.tame = () => {
    ws.sweepNow()
    if (document.getElementById('__ws_css')) return
    const st = document.createElement('style')
    st.id = '__ws_css'
    st.textContent =
      'html,body,*{scroll-behavior:auto!important;scroll-snap-type:none!important;overflow-anchor:none!important}' +
      '::-webkit-scrollbar{display:none!important}' +
      // The floating "Made in Framer" badge that Framer adds on top of sites.
      '#__framer-badge-container{display:none!important}'
    ;(document.head || document.documentElement).append(st)
  }

  /* ------------------------------------------------------------ measurement */

  /** Top edge in the layout, ignoring transforms used by reveal animations. */
  const layoutTop = (el) => {
    const s = scroller()
    let y = 0
    for (let e = el; e && e !== s; e = e.offsetParent) y += e.offsetTop + (e === el ? 0 : e.clientTop)
    if (s !== doc() && !(el.offsetParent && s.contains(el.offsetParent) && getComputedStyle(s).position !== 'static')) {
      let sy = 0
      for (let e = s; e; e = e.offsetParent) sy += e.offsetTop
      if (getComputedStyle(s).position === 'static') y -= sy + s.clientTop
    }
    return y
  }
  ws.layoutTop = layoutTop

  const kidsOf = (el) => (el.shadowRoot && !el.children.length ? el.shadowRoot.children : el.children)

  const flow = (el) => {
    const inFlow = []
    const floating = []
    for (const c of kidsOf(el)) {
      if (!(c instanceof HTMLElement) || SKIP.has(c.tagName)) continue
      const cs = getComputedStyle(c)
      if (cs.display === 'none' || cs.position === 'fixed') continue
      if (cs.display === 'contents') {
        inFlow.push(...flow(c))
        continue
      }
      if (BANNER.test(c.id + ' ' + (c.getAttribute('class') || '')) && c.offsetHeight < REF * 0.6) continue
      if (cs.position === 'sticky' && c.offsetHeight < REF * 0.3) continue
      if (c.offsetHeight < 24 || c.offsetWidth < innerWidth * 0.5) continue
      ;(cs.position === 'absolute' ? floating : inFlow).push(c)
    }
    return (inFlow.length ? inFlow : floating).sort((a, b) => layoutTop(a) - layoutTop(b))
  }

  const stacked = (els) =>
    els.every((e, i) => {
      if (!i) return true
      const p = els[i - 1]
      return layoutTop(e) >= layoutTop(p) + p.offsetHeight * 0.7
    })

  const headingIn = (el) => {
    const top = layoutTop(el)
    const list = [...(el.matches('h1,h2,h3') ? [el] : []), ...el.querySelectorAll('h1,h2,h3,[role=heading]')]
    let best = null
    for (const h of list) {
      if (!h.offsetHeight || !h.textContent.trim()) continue
      const y = layoutTop(h)
      if (y - top > Math.max(260, Math.min(el.offsetHeight * 0.6, REF * 0.7))) continue
      const size = parseFloat(getComputedStyle(h).fontSize)
      if (!best || size > best.size) best = { el: h, size, y }
    }
    if (best) return best
    // Pages built from styled divs have no heading tags: look for big text instead.
    const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
    for (let n = 0; w.nextNode() && n < 60; n++) {
      const t = w.currentNode.textContent.trim()
      const p = w.currentNode.parentElement
      if (t.length < 3 || !p || SKIP.has(p.tagName) || !p.offsetHeight) continue
      const size = parseFloat(getComputedStyle(p).fontSize)
      const y = layoutTop(p)
      if (size >= 28 && y - top <= Math.max(260, el.offsetHeight * 0.5) && (!best || size > best.size)) best = { el: p, size, y }
    }
    return best
  }

  const holdsPinnedScene = (el) =>
    [...el.querySelectorAll('*')].filter((c) => {
      return c.offsetHeight >= innerHeight * 0.5 && c.offsetWidth >= innerWidth * 0.5 && getComputedStyle(c).position === 'sticky'
    }).length === 1

  /** Would this wrapper read as several sections of equal weight? */
  const goodSplit = (parts) => {
    const heads = parts.map(headingIn)
    // The page title is always bigger, so it says nothing about the other headings.
    const isTitle = (h, i) => h.el.tagName === 'H1' || (i === 0 && layoutTop(parts[0]) < 200 && parts[0].offsetHeight >= 400)
    const lead = Math.max(0, ...heads.map((h, i) => (h && !isTitle(h, i) ? h.size : 0)))
    const equal = parts.filter((p, i) => heads[i] && heads[i].size >= lead * 0.8 && heads[i].size >= 24)
    if (equal.length < 2) return false
    const last = parts[parts.length - 1]
    const span = layoutTop(last) + last.offsetHeight - layoutTop(equal[0])
    return span / equal.length >= 300
  }

  const blocks = (el, depth = 0) => {
    const kids = flow(el)
    if (!kids.length || depth > 16) return [el]
    if (kids.length === 1) {
      const k = kids[0]
      if (k.offsetHeight < el.offsetHeight * 0.5 || k.classList.contains('pin-spacer')) return [el]
      return blocks(k, depth + 1)
    }
    if (!stacked(kids)) {
      // Decorative layers lie over the real content: follow the one that spans the block.
      const main = kids.filter((k) => k.offsetHeight >= el.offsetHeight * 0.85)
      return main.length === 1 ? blocks(main[0], depth + 1) : [el]
    }
    return kids.flatMap((k) => {
      if (k.classList.contains('pin-spacer') || holdsPinnedScene(k)) return [k]
      const inner = [...k.querySelectorAll('section,article')].filter((s) => s.offsetWidth > innerWidth * 0.5 && s.offsetHeight > 150)
      const parts = blocks(k, depth + 1)
      if (parts.length < 2) return [k]
      if (k.tagName === 'MAIN' || (inner.length >= 2 && !SEMANTIC.has(k.tagName))) return parts
      const tall = SEMANTIC.has(k.tagName) ? REF * 2.5 : REF * 1.2
      return k.offsetHeight > tall && goodSplit(parts) ? parts : [k]
    })
  }

  const clear = (c) => !c || c === 'transparent' || /,\s*0\)$/.test(c)
  const ground = (el) => {
    const cs = getComputedStyle(el)
    if (cs.backgroundImage !== 'none') return 'image:' + cs.backgroundImage.slice(0, 80)
    if (!clear(cs.backgroundColor)) return cs.backgroundColor
    const k = el.children.length === 1 ? el.children[0] : null
    return k instanceof HTMLElement && k.offsetHeight >= el.offsetHeight * 0.95 ? ground(k) : ''
  }

  const pathOf = (el) => {
    const out = []
    for (let e = el; e && e !== document.documentElement; e = e.parentElement) {
      out.unshift(e.tagName + ':' + [...(e.parentElement ? e.parentElement.children : [])].filter((x) => x.tagName === e.tagName).indexOf(e))
    }
    return out.join('>')
  }
  const byPath = (path) => {
    let e = document.documentElement
    for (const step of path.split('>')) {
      const [tag, n] = step.split(':')
      e = [...e.children].filter((x) => x.tagName === tag)[+n]
      if (!e) return null
    }
    return e
  }

  const isFooter = (el) =>
    el.matches('footer,[role=contentinfo]') ||
    [...el.querySelectorAll('footer,[role=contentinfo]')].some((f) => f.offsetHeight >= el.offsetHeight * 0.6)

  /** First thing a viewer would look at inside a block. */
  const contentTop = (el) => {
    const top = layoutTop(el)
    let best = Infinity
    const see = (e) => {
      const y = layoutTop(e)
      if (y >= top - 40 && y < best) best = y
    }
    const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
    for (let n = 0; w.nextNode() && n < 40; n++) {
      const p = w.currentNode.parentElement
      if (w.currentNode.textContent.trim() && p && !SKIP.has(p.tagName) && p.offsetHeight) see(p)
    }
    for (const m of [...el.querySelectorAll('img,video,canvas,picture')].slice(0, 12)) if (m.offsetHeight > 20 && m.offsetHeight < REF) see(m)
    return best === Infinity ? top : best
  }

  /* --------------------------------------------------------------- sections */

  ws.sections = () => {
    const s = scroller()
    const list = blocks(s === doc() ? document.body : s)
    const out = []
    let prevGround = ''
    list.forEach((el) => {
      const top = layoutTop(el)
      const height = el.offsetHeight
      const h = headingIn(el)
      const g = ground(el)
      const changed = g !== prevGround && (g || prevGround)
      prevGround = g
      const bar = top < 10 && height < 200 && (!h || h.el.tagName !== 'H1')
      if (bar) return
      const starts =
        !out.length ||
        (SEMANTIC.has(el.tagName) && height >= 150 && (h || height >= 280)) ||
        (h && h.size >= 20) ||
        (changed && height >= 280) ||
        height >= REF * 0.6
      const last = out[out.length - 1]
      // So far the section is only its title: this block is what the title is about.
      const titleOnly = last && last.label && last.height < 200 && !h
      if (!starts || titleOnly) {
        last.height = top + height - last.top
        return
      }
      // A heading that sits just above its own block is one section, not two.
      if (last && top - last.top < 60) {
        last.height = top + height - last.top
        return
      }
      const content = Math.min(contentTop(el), h ? h.y : Infinity)
      out.push({ el, head: h && h.el, top: Math.min(top, content), height, flush: !!g && !!changed, content, footer: isFooter(el), label: h ? h.el.textContent.trim().replace(/\s+/g, ' ').slice(0, 60) : '' })
    })
    if (out.length < 2) {
      const heads = [...document.querySelectorAll('h1,h2')].filter((h) => h.offsetHeight && !h.closest('dialog,nav'))
      if (heads.length > out.length) {
        return heads.map((el, i) => {
          const top = layoutTop(el)
          const next = heads[i + 1] ? layoutTop(heads[i + 1]) : ws.pageHeight()
          return { el, head: el, top, height: next - top, flush: false, content: top, footer: false, label: el.textContent.trim().slice(0, 60) }
        })
      }
    }
    return out
  }

  /** Bottom edge of whatever bar is stuck to the top of the screen right now. */
  ws.headerBottom = () => {
    let bottom = 0
    let solid = false
    const look = (el, cs) => {
      const r = el.getBoundingClientRect()
      if (r.top > 48 || r.bottom < 12 || r.width < innerWidth * 0.3 || +cs.opacity < 0.1 || cs.visibility === 'hidden') return
      if (r.height > REF * 0.3) {
        if (cs.position === 'fixed') for (const k of [...el.children].slice(0, 3)) if (k instanceof HTMLElement && k.getBoundingClientRect().height < REF * 0.3) look(k, getComputedStyle(k))
        return
      }
      if (r.height < 20 || !el.textContent.trim()) return
      if (r.bottom > bottom) bottom = r.bottom
      if (!clear(cs.backgroundColor) || cs.backdropFilter !== 'none') solid = true
    }
    for (const el of document.querySelectorAll('body *')) {
      if (!(el instanceof HTMLElement)) continue
      const cs = getComputedStyle(el)
      if (cs.position !== 'fixed' && cs.position !== 'sticky') continue
      if (cs.position === 'sticky' && cs.top === 'auto') continue
      if (cs.display !== 'none') look(el, cs)
    }
    return { bottom: Math.round(bottom), solid }
  }

  /** Scroll position that shows a section best with a header this tall on screen. */
  ws.stopFor = (sec, header) => {
    const air = sec.content - sec.top
    // Coloured or full-screen sections line up edge to edge if their content clears the header.
    if (sec.flush || sec.height >= innerHeight * 0.9) {
      if (air >= header + 16) return sec.top
      return sec.top - Math.max(0, header - Math.max(0, air - 24))
    }
    return sec.content - Math.min(120, Math.max(40, air)) - Math.max(0, header - Math.max(0, Math.min(120, air) - 40))
  }

  const wait = (ms) => new Promise((r) => (window.__clk ? window.__clk.real(r, ms) : setTimeout(r, ms)))

  /** Wait until the page has stopped growing. */
  const settle = async () => {
    ws.scrollTo(0)
    for (let i = 0, last = -1; i < 12 && last !== ws.pageHeight(); i++) {
      last = ws.pageHeight()
      await wait(120)
    }
    return ws.pageHeight()
  }
  /** Walk down the page once so lazy content loads, then measure from the top. */
  ws.scout = async ({ limit = 60000, budget = 14000 } = {}) => {
    ws.tame()
    ws.findScroller()
    const t0 = Date.now()
    for (let y = 0; y < Math.min(ws.max(), limit) && Date.now() - t0 < budget; y += innerHeight * 0.6) {
      ws.progress = { phase: 'reading', progress: Math.min(1, Math.max(y / Math.max(1, Math.min(ws.max(), limit)), (Date.now() - t0) / budget)), found: 0 }
      ws.scrollTo(y)
      await wait(110)
    }
    ws.scrollTo(ws.max())
    await wait(250)
    ws.sweepNow()
    let height = await settle()
    let result = await measure()
    // Something arrived while measuring and moved the rest: measure again.
    for (let again = 0; again < 3; again++) {
      const now = await settle()
      if (Math.abs(now - height) < 3) break
      height = now
      result = await measure()
    }
    return { height: Math.round(ws.pageHeight()), sections: result, title: document.title }
  }

  /** Every section, with the spot where the video should stop for it. */
  const measure = async () => {
    const found = ws.sections()
    const result = []
    for (const [i, sec] of found.entries()) {
      ws.progress = { phase: 'sections', progress: i / found.length, found: i + 1 }
      let header = 0
      // A section that begins near the top of the page is what the video opens on.
      let stop = 0
      if (sec.top >= 280) {
        ws.scrollTo(Math.min(sec.top, ws.max()))
        await wait(220)
        header = ws.headerBottom().bottom
        stop = ws.stopFor(sec, header)
        // Go there and look: the heading has to be clear of the header for real.
        if (sec.head && stop > 0 && stop < ws.max()) {
          ws.scrollTo(stop)
          await wait(260)
          header = Math.max(header, ws.headerBottom().bottom)
          const short = header + (sec.head.getBoundingClientRect().height ? 28 : 0) - sec.head.getBoundingClientRect().top
          if (short > 0 && short < 260) stop -= short
        }
      }
      const st = getComputedStyle(sec.el).position
      result.push({
        top: Math.round(sec.top),
        height: Math.round(sec.height),
        stop: Math.max(0, Math.round(stop)),
        footer: sec.footer,
        label: sec.label,
        path: st === 'sticky' || st === 'fixed' ? '' : pathOf(sec.el),
        header,
      })
    }
    return result
  }

  /* ---------------------------------------------------------- the big picture */

  const hidden = new Set()
  /** Floating bars and banners would show up again in every slice. Only the first
   *  slice keeps what sits at its top; backdrops that fill the window stay. */
  ws.hideFloating = (first) => {
    for (const el of document.querySelectorAll('body *')) {
      const pos = getComputedStyle(el).position
      if (hidden.has(el) || (pos !== 'fixed' && pos !== 'sticky')) continue
      const r = el.getBoundingClientRect()
      if (!r.width || !r.height || r.height > innerHeight * 0.6) continue
      if (pos === 'sticky' && (r.top > 140 || r.width < innerWidth * 0.5 || Math.abs(layoutTop(el) - ws.y() - r.top) < 2)) continue
      if (first && r.bottom < innerHeight * 0.8) continue
      hidden.add(el)
      el.style.setProperty('transition', 'none', 'important')
      el.style.setProperty('opacity', '0', 'important')
    }
  }

  /* -------------------------------------------------------------- recording */

  /** How far a section has moved since it was measured. */
  const anchors = new Map()
  ws.drift = (a) => {
    if (!a || !a.path) return 0
    if (!anchors.has(a.path)) anchors.set(a.path, byPath(a.path))
    const el = anchors.get(a.path)
    return el && el.isConnected ? layoutTop(el) - a.top : 0
  }
})()
