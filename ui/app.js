'use strict'
// Asks the server how things are every two seconds and shows it as a body.

let state = null, picked = '', shape = '', lost = false
const warm = {}, spots = {}

const ms = (us) => us >= 1e7 ? Math.round(us / 1e6) + ' s' : us >= 1e6 ? (us / 1e6).toFixed(1) + ' s' : us >= 1e4 ? Math.round(us / 1e3) + ' ms' : (us / 1e3).toFixed(1) + ' ms'
const pct = (mille) => (mille >= 100 || mille % 10 === 0 ? Math.round(mille / 10) : (mille / 10).toFixed(1)) + '%'
const clock = (t) => new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
const when = (t) => new Date(t).toDateString() === new Date().toDateString() ? clock(t) : new Date(t).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
const span = (from, to) => { const s = Math.max(0, Math.round((to - from) / 1000)); return s < 90 ? s + ' s' : s < 5400 ? Math.round(s / 60) + ' min' : Math.round(s / 3600) + ' h' }
const some = (n, one, many = one + 's') => n + ' ' + (String(n) === '1' ? one : many)
const ask = async (path) => { const r = await fetch(path); if (!r.ok) throw new Error((await r.json().catch(() => ({}))).message || 'the server said ' + r.status); return r.json() }

// ---------- where everything is ----------

/** Puts callers left of what they call. Returns names in columns. */
function columns(nodes, links) {
  const depth = Object.fromEntries(nodes.map((n) => [n.name, 0]))
  // Longest way from the left. Loops stop growing after as many rounds as there are nodes.
  for (let i = 0; i < nodes.length; i++) {
    let moved = false
    for (const l of links) if (l.from !== l.to && depth[l.to] < depth[l.from] + 1 && depth[l.from] + 1 < nodes.length) { depth[l.to] = depth[l.from] + 1; moved = true }
    if (!moved) break
  }
  const cols = []
  for (const n of [...nodes].sort((a, b) => a.name < b.name ? -1 : 1)) (cols[depth[n.name]] ??= []).push(n.name)
  const full = cols.filter(Boolean)
  // Order each column by the middle of what calls it, so vessels cross less.
  const row = {}
  full.forEach((c, i) => {
    if (i) { const mid = (n) => { const up = links.filter((l) => l.to === n && row[l.from] !== undefined).map((l) => row[l.from]); return up.length ? up.reduce((a, b) => a + b) / up.length : .5 }; const m = Object.fromEntries(c.map((n) => [n, mid(n)])); c.sort((a, b) => m[a] - m[b]) }
    c.forEach((n, k) => { row[n] = (k + .5) / c.length })
  })
  return { full, row }
}

const map = $('map'), o = organ(map, 24, 10), labels = {}
const scale = () => clamp(map.clientWidth / 900, .5, 1)
const kind = (name) => view.nodes.find((n) => n.name === name)?.kind
/** Where requests come in: a service nobody calls, or a gateway, whose callers are only names. */
const heart = (name) => kind(name) === 'gateway' || kind(name) !== 'caller' && !view.links.some((l) => l.to === name && l.from !== name)
const size = (name) => heart(name) ? 46 : ['service', 'caller', 'tool'].includes(kind(name)) ? 17 : 21

/** Works out places again only when a service or a call is new. */
function arrange() {
  const now = view.nodes.map((n) => n.name).sort().join() + view.links.map((l) => l.from + '>' + l.to).sort().join()
  if (now === shape) return
  shape = now
  const { full, row } = columns(view.nodes, view.links), most = Math.max(1, ...full.map((c) => c.length))
  map.style.height = clamp(most * 118, 330, 760) + 'px'
  for (const n in spots) delete spots[n]
  full.forEach((c, i) => { for (const n of c) spots[n] = [full.length === 1 ? .5 : .08 + .84 * i / (full.length - 1), row[n] * .9 + .02] })
  for (const n in labels) if (!spots[n]) { labels[n].remove(); delete labels[n] }
  for (const n in spots) if (!labels[n]) map.append(labels[n] = el('button', { type: 'button', onclick: () => { picked = n; show() } }))
}

const ease = (key, to) => (warm[key] = key in warm && !calm.matches ? warm[key] + (to - warm[key]) * .08 : to)
const wake = animate(map, (t) => {
  o.fit()
  if (!state || !view.nodes.length) { o.draw([[o.w / 2, o.h / 2, 60 * (1 + .04 * thump(t / 2 % 1)), 0, 0]], [], t / 2 % 1); return }
  const live = (timed || fitting()) === 'live', f = live ? state.open?.finding : null, k = scale(), g = o.g, busy = live && !f && state.was_per_minute > 0 && state.per_minute > state.was_per_minute * 2
  const u = calm.matches ? .5 : t / (f ? .95 : busy ? .55 : 1.25) % 1, at = (n) => [spots[n][0] * o.w, spots[n][1] * o.h]
  const names = Object.keys(spots), hurt = (n) => !!f && f.path.includes(n)
  const bulbs = names.map((n) => {
    const cause = f?.cause === n
    return [...at(n), size(n) * k * (1 + (heart(n) ? .05 : .03) * thump(u)) + ease('r' + n, cause ? 5 * k : 0), ease('h' + n, cause || hurt(n) ? 1 : 0), ease('c' + n, cause && f.ill === 'clot' ? 1 : 0)]
  })
  // While another page is shown, what is new has no place yet.
  const vessels = view.links.filter((l) => l.from !== l.to && spots[l.from] && spots[l.to]).map((l) => {
    const bad = hurt(l.from) && hurt(l.to), last = bad && l.to === f.cause
    return { ...l, bad, last, pts: o.path(at(l.from), at(l.to), [.5, 0, 0]), heat: ease('v' + l.from + l.to, bad ? 1 : 0), r: [(heart(l.from) ? 11 : 7) * k, ease('e' + l.from + l.to, last && f.ill === 'clot' ? 10 : 5) * k], soft: (heart(l.from) ? 24 : 12) * k + 2 }
  })
  o.draw(bulbs, vessels, u)
  const top = Math.max(1, ...view.links.map((l) => l.rate))
  vessels.forEach((v, line) => {
    if (!v.rate) return
    const clot = v.last && f.ill === 'clot', back = v.last && f.ill === 'bounce', n = Math.round((3 + (busy ? 20 : 9) * Math.sqrt(v.rate / top)) * (clot ? 2.2 : 1) * Math.max(k, .7))
    for (let i = 0; i < n; i++) {
      let p = (i / n + chance(i, line) * .05 + t * (busy ? .32 : clot ? .05 : .16)) % 1
      if (clot) p = .93 * (1 - Math.pow(1 - p, 2.6))
      if (back && chance(i, 5) < .6) p = .9 * (1 - Math.abs(p * 2 - 1))
      const [x, y, dx, dy] = o.along(v.pts, p), side = (chance(i, line + 7) - .5) * (v.r[0] + (v.r[1] - v.r[0]) * p) * 1.15
      o.cell(x - dy * side, y + dx * side, (2 + 1.1 * chance(i, 3)) * Math.max(k, .75), t * (.6 + chance(i, 2)) + i, v.bad || busy, .95)
    }
  })
  bulbs.forEach(([x, y, r, heat], b) => { if (names[b] !== f?.cause || f.ill !== 'clot') for (let i = 0; i < (heart(names[b]) ? 16 : 4); i++) { const a = i * 2.4 + t * .25, d = r * .74 * Math.sqrt(chance(i, b)); o.cell(x + Math.cos(a) * d, y + Math.sin(a) * d, 2.3 * Math.max(k, .75), t + i, heat > .5, .7) } })
  const c = f ? names.indexOf(f.cause) : -1
  if (c < 0) return
  const [x, y, r] = bulbs[c], R = r + 9 * k
  if (f.ill === 'burst') for (let i = 0; i < 34; i++) { const p = calm.matches ? chance(i, 4) : (chance(i, 4) + t * (.4 + .3 * chance(i, 8))) % 1, a = -2.95 + 2.75 * chance(i, 6), d = r * .7 + (1 - (1 - p) * (1 - p)) * (34 + 40 * chance(i, 9)) * k; o.cell(x + Math.cos(a) * d, y + Math.sin(a) * d + p * p * 34 * k, (4.2 - 2 * p) * Math.max(k, .75), t * 4 + i, true, Math.min(1, 2.2 * (1 - p))) }
  g.strokeStyle = '#ff4258'; g.lineWidth = 1.5; g.beginPath(); g.arc(x, y, R, 0, 7)
  for (const [cx, cy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { g.moveTo(x + cx * (R - 5), y + cy * (R - 5)); g.lineTo(x + cx * (R + 5), y + cy * (R + 5)) }
  g.stroke()
})
addEventListener('resize', () => { place(); wake() })

// ---------- now ----------

function place() {
  if (!state) return
  const cause = (timed || fitting()) === 'live' ? state.open?.finding.cause : ''
  for (const n in labels) {
    labels[n].style.left = spots[n][0] * 100 + '%'
    labels[n].style.top = `calc(${spots[n][1] * 100}% + ${size(n) * scale() + (n === cause ? 17 : 7)}px)`
  }
}

const list = (items) => el('ul', { style: 'padding:0' }, ...items.map((x) => el('li', {}, x)))
const links = (ids) => ids.flatMap((id, i) => [i ? '  ' : '', el('a', { href: '#/request/' + id }, id.slice(0, 8))])

// ---------- which flow is shown ----------

const PERIOD = { live: [0, 'live'], '24h': [24, 'last 24 hours'], '7d': [168, 'last 7 days'], '30d': [720, 'last 30 days'] }
// `timed` and `chosen` are the time and the service that were asked for: '' for the shortest time with something in it, and for all services.
let timed = '', chosen = '', linked = [], gates = [], flow = null, view = { nodes: [], links: [] }

/** Live for whole requests, which can be watched. Lists of calls need more time to draw anything. */
function fitting() {
  const from = linked.filter((s) => !chosen || s.service === chosen), last = Math.max(0, ...from.map((s) => s.last)), ago = (state.now - last) / 36e5
  if (state.open && !chosen || state.nodes.length && (!chosen || state.nodes.some((n) => n.name === chosen))) return 'live'
  return ago < 24 ? '24h' : ago < 168 ? '7d' : '30d'
}

/** What leads to `name` or away from it. */
function around(name, links) {
  const seen = new Set([name])
  for (const [from, to] of [['from', 'to'], ['to', 'from']]) { const next = [name]; while (next.length) { const n = next.pop(); for (const l of links) if (l[from] === n && !seen.has(l[to])) { seen.add(l[to]); next.push(l[to]) } } }
  return seen
}

/** The nodes and links to draw, whatever they were read from. `rate` only compares links with each other. */
function look(at) {
  const listed = (n) => ({ ...n, p95: 0, small: !n.calls ? 'quiet' : n.failed >= 100 ? pct(n.failed) + ' errors' : ms(n.took), sick: n.failed >= 100 })
  if (at !== 'live') { const d = flow?.key === at + '/' + chosen ? flow.data : { nodes: [], links: [] }; return { ...d, nodes: d.nodes.map(listed), links: d.links.map((l) => ({ ...l, rate: l.calls })) } }
  const has = new Set(state.nodes.map((n) => n.name)), pairs = new Set(state.links.map((l) => l.from + '\n' + l.to))
  const nodes = [...state.nodes.map((n) => ({ ...n, label: n.name, seen: true, small: !n.per_minute ? 'quiet' : n.failed >= 10 ? pct(n.failed) + ' errors' : ms(n.p95) })), ...state.lists.nodes.filter((n) => !has.has(n.name)).map(listed)]
  const links = [...state.links.map((l) => ({ ...l, rate: l.per_minute })), ...state.lists.links.filter((l) => !pairs.has(l.from + '\n' + l.to)).map((l) => ({ ...l, rate: l.calls / 15 }))]
  if (!chosen) return { nodes, links }
  const near = around(chosen, links)
  return { nodes: nodes.filter((n) => near.has(n.name)), links: links.filter((l) => near.has(l.from) && near.has(l.to)) }
}

/** Asks for the shown period again when it is another one or old. */
async function freshen(at) {
  const key = at + '/' + chosen
  if (at === 'live' || flow?.key === key && Date.now() - flow.at < 10000) return
  const now = Date.now(), data = await ask(`/api/flow?from=${now - PERIOD[at][0] * 36e5}&to=${now + 60000}&service=${encodeURIComponent(chosen)}`)
  if (key !== (timed || fitting()) + '/' + chosen) return
  flow = { key, data, at: now }; show()
}

function views(at) {
  const box = $('views'), now = [at, chosen, ...linked.map((s) => s.service)].join('\n')
  if (box.dataset.now === now) return
  box.dataset.now = now
  const button = (name, on, press) => el('button', { type: 'button', 'aria-pressed': String(on), onclick: () => { press(); show() } }, name)
  const times = el('div', { className: 'tabs', role: 'group', 'aria-label': 'time' }, ...Object.keys(PERIOD).map((p) => button(p, p === at, () => { timed = p })))
  const names = linked.map((s) => s.service)
  // With another service, the time that fits it is chosen again.
  box.replaceChildren(times, names.length > 1 ? el('div', { className: 'tabs', role: 'group', 'aria-label': 'service' }, button('all', !chosen, () => { chosen = ''; timed = '' }), ...names.map((n) => button(n, n === chosen, () => { chosen = n; timed = '' }))) : '')
}

function first() {
  const cmd = 'traceblood run -- python app.py', g = gates[0]
  if (g) {
    const [said, how] = HOW[g.state](g)
    $('head').replaceChildren(el('span', { className: 'stamp calm' }, 'waiting'), el('h1', {}, `no calls from ${g.name} yet.`), el('p', { className: how }, said), el('p', { className: 'gray' }, 'its flow is drawn here after the first call.'))
    return
  }
  $('head').replaceChildren(el('span', { className: 'stamp calm' }, 'waiting'), el('h1', {}, 'nothing connected yet.'), el('p', {}, el('a', { className: 'go', href: '#/connect' }, 'connect LiteLLM')), el('p', { className: 'soft', style: 'margin-top:26px' }, 'or watch a Python app. start it like this:'),
    el('pre', {}, cmd, ' ', el('button', { type: 'button', className: 'copy', onclick: (e) => { navigator.clipboard?.writeText(cmd); e.target.textContent = 'copied' } }, 'copy')), el('p', { className: 'gray' }, 'then use the app. what it does shows up here a few seconds later.'))
}

/** The top of the page when there is no live comparison to report. */
function summary(at) {
  const d = at === 'live' ? state.lists : flow?.key === at + '/' + chosen ? flow.data : null
  const live = at === 'live' && !chosen, trouble = state.open?.finding
  const what = d && [d.requests ? some(d.requests.toLocaleString('en'), 'request') : '', d.calls ? some(d.calls.toLocaleString('en'), 'AI call') : ''].filter(Boolean).join(' and ')
  $('head').replaceChildren(el('span', { className: 'stamp calm' }, at === 'live' ? 'last 15 minutes' : PERIOD[at][1]),
    el('h1', {}, !d ? 'looking…' : at === 'live' && chosen ? `the flow of ${chosen}.` : what ? `${what}${d.cost ? ', ' + money(d.cost) : ''}.` : 'nothing in this time.'),
    d && !(at === 'live' && chosen) && what ? el('p', { className: 'soft' }, d.failed ? el('span', { className: 'hot' }, `${d.failed.toLocaleString('en')} failed. `) : 'none failed. ', `the last one was ${span(d.last, state.now)} ago.`) : '',
    trouble && !live ? el('p', {}, el('button', { type: 'button', className: 'hot', onclick: () => { timed = ''; chosen = ''; show() } }, `${trouble.title} look at it`)) : '')
}

function show() {
  const s = state, at = timed || fitting()
  $('pulse').replaceChildren(lost ? el('span', { className: 'hot' }, 'the server is not answering') : s.nodes.length ? `${some(s.per_minute, 'request')} a minute` : '')
  document.title = s.open ? `${s.open.finding.cause || 'trouble'}: TraceBlood` : 'TraceBlood'
  for (const h of ['map', 'facts', 'verdict', 'views']) $(h).hidden = false
  if (!linked.length && !s.nodes.length) { view = { nodes: [], links: [] }; arrange(); first(); $('views').hidden = true; $('facts').textContent = ''; $('verdict').hidden = true; past(); return }
  freshen(at).catch(() => {})
  view = look(at)
  // Trouble elsewhere is only mentioned.
  const f = at === 'live' && (!chosen || view.nodes.some((n) => n.name === s.open?.finding.service)) ? s.open?.finding : null
  views(at); arrange(); place()
  if (!view.nodes.some((n) => n.name === picked)) picked = ''
  const shown = picked || (view.nodes.some((n) => n.name === f?.cause) ? f.cause : '') || view.nodes.find((n) => heart(n.name))?.name || view.nodes[0]?.name
  for (const n of view.nodes) {
    const b = labels[n.name]
    b.className = n.name === f?.cause ? 'cause' : n.sick ? 'sick' : ''
    b.title = n.label
    b.setAttribute('aria-pressed', n.name === shown)
    b.replaceChildren(el('span', {}, n.label), el('small', {}, n.small))
  }
  const n = view.nodes.find((x) => x.name === shown), learning = s.before < 20
  $('facts').replaceChildren(...(n ? about(n, at, f) : []))
  $('verdict').hidden = !f
  if (f) {
    $('head').replaceChildren(el('span', { className: 'stamp' }, f.cause || 'unclear'), el('h1', {}, f.title), el('p', { className: 'soft' }, `${f.service} ${f.name}, since ${clock(s.open.since)}, for ${span(s.open.since, s.now)}`))
    $('verdict').replaceChildren(el('div', {}, el('h4', {}, 'why'), list(f.why), el('h4', { style: 'margin-top:18px' }, 'requests that show it'), el('p', {}, ...links(f.traces))),
      el('div', { className: 'out' }, el('h4', {}, 'ruled out'), list(f.out), el('h4', { style: 'margin-top:18px' }, 'confidence: ', el('span', { className: 'white' }, f.sure))))
  } else if (at !== 'live' || chosen || !s.nodes.length) summary(at)
  else {
    $('head').replaceChildren(el('span', { className: 'stamp calm' }, learning ? 'learning' : 'healthy'), el('h1', {}, learning ? 'getting to know what is normal.' : 'nothing is broken.'),
      el('p', { className: 'soft' }, learning ? `${s.before} of 20 requests seen so far. it can name causes after that.` : `compared with ${some(s.before, 'earlier request')}.`))
  }
  past()
}

/** The line about the chosen node. */
function about(n, at, f) {
  const name = el('span', { className: n.name === f?.cause ? 'hot' : 'white' }, n.label + (n.version ? ' ' + n.version : ''))
  if (n.seen) return [name, n.per_minute ? `: ${some(n.per_minute, 'call')} a minute. 95% under ${ms(n.p95)}${n.was_p95 ? `, normally ${ms(n.was_p95)}` : ''}. errors ${pct(n.failed)}${n.was_p95 ? `, normally ${pct(n.was_failed)}` : ''}. ` : ': no calls right now. ', el('a', { href: '#/requests/' + encodeURIComponent(n.name) }, 'its requests')]
  const to = n.only.length ? el('a', { href: '#/calls/' + encodeURIComponent(n.only.map((x) => 'is=' + encodeURIComponent(x)).join('&')) }, n.kind === 'caller' ? 'its calls' : 'calls through it') : ['caller', 'gateway', 'model', 'tool'].includes(n.kind) ? '' : el('a', { href: '#/requests/' + encodeURIComponent(n.name) }, 'its latest requests')
  return [name, `: ${some(n.calls.toLocaleString('en'), n.kind === 'tool' ? 'use' : 'call')} in the ${at === 'live' ? 'last 15 minutes' : PERIOD[at][1]}. ${n.calls ? `${ms(n.took)} on average. errors ${pct(n.failed)}. ` : ''}${n.cost ? money(n.cost) + '. ' : ''}`, to]
}

function past() {
  $('past').replaceChildren(...(state.past.length ? [el('h2', {}, 'earlier'), ...state.past.map((c) => el('details', {}, el('summary', {}, el('span', { className: 'gray' }, when(c.since)), el('span', { className: 'hot' }, c.finding.cause || 'unclear'), el('span', {}, c.finding.title), el('span', { className: 'gray right' }, span(c.since, c.until))),
    el('div', { className: 'verdict' }, el('div', {}, list(c.finding.why), el('p', { className: 'say' }, ...links(c.finding.traces))), el('div', { className: 'out' }, list(c.finding.out)))))] : []))
}

// ---------- requests ----------

/** Whole requests, or only the calls to models in them. */
const kinds = (now) => el('p', { className: 'tabs kinds' }, ...[['requests', 'whole requests'], ['calls', 'AI calls']].map(([page, name]) => el('a', { href: '#/' + page, ...(page === now ? { 'aria-current': 'true' } : {}) }, name)))

async function requests(service) {
  const seen = service ? [] : await ask('/api/sources'), ai = seen.some((s) => s.calls)
  if (ai && !seen.some((s) => s.requests)) return calls()
  const page = $('page'), body = el('div', {}), bar = el('div', { className: 'tabs' })
  page.replaceChildren(el('h1', {}, service ? 'requests through ' + service : 'requests'), ai ? kinds('requests') : '', bar, body)
  const load = async (only) => {
    const rows = await ask(`/api/traces?only=${only}&service=${encodeURIComponent(service)}`), top = Math.max(1, ...rows.map((r) => r.took))
    body.replaceChildren(...rows.map((r) => {
      const fill = el('i', { className: r.failed ? 'bad' : '' }); fill.style.width = r.took / top * 100 + '%'
      return el('a', { className: 'row line', href: '#/request/' + r.trace }, el('span', { className: 'gray' }, when(r.at)), el('span', {}, r.service, ' ', el('span', { className: 'gray' }, r.name), r.error ? el('span', { className: 'hot' }, '  ' + r.error) : ''), el('span', { className: 'track' }, fill), el('span', { className: 'right soft' }, ms(r.took)))
    }), ...(rows.length ? [] : [el('p', { className: 'soft' }, only === 'failed' ? 'none failed.' : 'none yet.')]))
  }
  tabs(bar, ['newest', 'slowest', 'failed'], (i) => load(['', 'slow', 'failed'][i]).catch(oops))
}

// ---------- calls to models ----------

const callLink = (r) => r.trace.startsWith('litellm:') ? '#/call/' + encodeURIComponent(r.id) : '#/request/' + r.trace

/** `only` is a part of a query, such as `is=model%3Aopus`. */
async function calls(only = '') {
  const whole = (await ask('/api/sources')).some((s) => s.requests), page = $('page'), body = el('div', {}), bar = el('div', { className: 'tabs' })
  const of = new URLSearchParams(only).getAll('is').map((x) => x.slice(x.indexOf(':') + 1)).filter((x) => x !== 'not set').join(', ')
  page.replaceChildren(el('h1', {}, only ? `AI calls of ${of || 'unknown callers'}` : 'AI calls'), only ? el('p', {}, el('a', { href: '#/calls' }, 'show all calls')) : whole ? kinds('calls') : '', bar, body)
  const load = async (more) => {
    const rows = await ask(`/api/records?source=calls&from=0&to=${Date.now() + 60000}&limit=200${more}${only && '&' + only}`), top = Math.max(1, ...rows.map((r) => r.took))
    body.replaceChildren(...rows.map((r) => {
      const fill = el('i', { className: r.failed ? 'bad' : '' }); fill.style.width = r.took / top * 100 + '%'
      return el('a', { className: 'row line call', href: callLink(r) }, el('span', { className: 'gray' }, when(r.at / 1e6)), el('span', {}, r.model, ' ', r.failed ? el('span', { className: 'hot' }, r.error || 'failed') : el('span', { className: 'gray' }, [r.user, r.key].filter(Boolean).join(', '))),
        el('span', { className: 'right gray' }, r.failed ? '' : `${count(r.input)} → ${count(r.output)}`), el('span', { className: 'right' }, r.failed ? '' : r.priced ? money(r.cost) : 'no price'), el('span', { className: 'track' }, fill), el('span', { className: 'right soft' }, ms(r.took / 1e3)))
    }), ...(rows.length ? [] : [el('p', { className: 'soft' }, 'none.')]))
  }
  tabs(bar, ['newest', 'slowest', 'most expensive', 'failed'], (i) => load(['', '&sort=took', '&sort=cost', '&is=result:failed'][i]).catch(oops))
}

async function call(id) {
  const { call: c, around } = await ask('/api/calls?id=' + encodeURIComponent(id)), d = Object.fromEntries(c.more.map((a) => [a.k, a.v]))
  const start = around[0].at, all = Math.max(1, ...around.map((x) => x.at + x.took - start)), usd = (v) => money(Math.round(v * 1e9))
  const line = (x) => {
    const bar = el('i', { className: x.failed ? 'bad' : '' }); bar.style.left = (x.at - start) / all * 100 + '%'; bar.style.width = Math.max(.25, x.took / all * 100) + '%'
    const me = x.id === c.id, what = el('span', {}, el('span', { className: x.failed ? 'hot' : me ? '' : 'soft' }, x.tool || x.model), ' ', el('span', { className: x.failed ? 'hot' : 'gray' }, x.failed ? x.error : x.tool ? 'tool' : me && around.length > 1 ? 'this call' : 'AI call'))
    return el(x.tool || me ? 'div' : 'a', { className: 'row', ...(x.tool || me ? {} : { href: callLink(x) }) }, what, el('span', { className: 'track' }, bar), el('span', { className: 'right soft' }, ms(x.took / 1e3)))
  }
  // LiteLLM counts what the cache cost as part of the input.
  const cache = (+d.cost_cached || 0) + (+d.cost_cache_written || 0), input = d.cost_input - cache
  const group = (name, rows) => { const known = rows.filter(([, v]) => v); return known.length ? el('div', {}, el('h4', {}, name), el('dl', {}, ...known.flatMap(([k, v]) => [el('dt', {}, k), el('dd', {}, v)]))) : '' }
  const some0 = (v, say) => +v ? say(+v) : ''
  const tools = around.filter((x) => x.tool).length, others = around.length - tools - 1
  $('page').replaceChildren(el('h1', {}, c.model), el('p', { className: 'soft' }, `${new Date(c.at / 1e6).toLocaleString([], { dateStyle: 'medium', timeStyle: 'medium' })}. it ${c.failed ? 'failed after' : 'took'} ${ms(c.took / 1e3)}${c.failed ? '' : c.priced ? ` and cost ${money(c.cost)}` : '. its price is not known'}.`),
    c.failed ? el('p', { className: 'hot' }, d.error || c.error) : '',
    el('div', { className: 'steps' }, ...around.map(line)),
    el('div', { className: 'about' },
      group('tokens', [['in', c.failed ? '' : c.input.toLocaleString('en')], ['of these, from cache', some0(d.cached, (v) => `${v.toLocaleString('en')} (${Math.round(v / c.input * 100)}%)`)], ['written to cache', some0(d.cache_written, (v) => v.toLocaleString('en'))], ['out', c.failed ? '' : c.output.toLocaleString('en')], ['of these, thinking', some0(d.reasoning, (v) => v.toLocaleString('en'))]]),
      group('cost', d.cost_input === undefined || c.failed ? [['total', !c.failed && c.priced ? money(c.cost) : '']] : [['new input', usd(input < 0 ? d.cost_input : input)], ['read from cache', some0(d.cost_cached, usd)], ['written to cache', some0(d.cost_cache_written, usd)], ['output', usd(d.cost_output || 0)], ['tools', some0(d.cost_tools, usd)], ['total', money(c.cost)]]),
      group('who', [['person', c.user || 'not set'], ['team', c.team || 'not set'], ['API key', c.key || 'not set'], ['program', d.program]]),
      group('how', [['first word after', d.first && c.took - d.first > 5e6 ? ms(d.first / 1e3) : ''], ['asked for', d.asked_for], ['provider', c.provider], ['sent to', d.sent_to], ['kind', c.name], ['retries', some0(d.retries, String)], ['other models tried', some0(d.fallbacks, String)], ['error code', d.error_code], ['LiteLLM id', c.id]])),
    el('p', { className: 'gray say' }, `${tools || others ? `${[tools ? some(tools, 'tool step') : '', others ? some(others, 'other AI call') : ''].filter(Boolean).join(' and ')} belong to the same question. ` : ''}TraceBlood does not store the question or the answer.`))
}

/** Framework chatter: true, but not worth a line unless asked for. */
const noise = (s) => s.kind === 'internal' && / http (send|receive)$/.test(s.name)

async function request(id) {
  const t = await ask('/api/traces/' + encodeURIComponent(id)), page = $('page'), kids = {}, ids = new Set(t.steps.map((s) => s.id))
  for (const s of t.steps) (kids[ids.has(s.parent) && s.parent !== s.id ? s.parent : ''] ??= []).push(s)
  const rows = [], seen = new Set()
  const walk = (up, deep) => { for (const s of kids[up] ?? []) if (!seen.has(s.id)) { seen.add(s.id); rows.push([s, deep]); walk(s.id, deep + 1) } }
  walk('', 0)
  for (const s of t.steps) if (!seen.has(s.id)) rows.push([s, 0])
  // Time in a step itself: what its children don't cover.
  const own = (s) => { let upto = s.from, sum = 0; for (const c of [...(kids[s.id] ?? [])].sort((a, b) => a.from - b.from)) { const from = Math.max(c.from, upto), to = Math.min(c.from + c.took, s.from + s.took); if (to > from) { sum += to - from; upto = to } } return s.took - sum }
  const failed = rows.find(([s]) => s.failed && !noise(s) && !(kids[s.id] ?? []).some((c) => c.failed && !noise(c)))?.[0], place = (s) => s.peer && !(kids[s.id] ?? []).some((c) => c.kind === 'server') ? s.peer : s.service
  // Several calls to one place add up, so places are compared, not single steps.
  const spent = {}
  for (const [s] of rows) (spent[place(s)] ??= { sum: 0, steps: [] }).sum += own(s), spent[place(s)].steps.push(s)
  const [where, most] = Object.entries(spent).sort((a, b) => b[1].sum - a[1].sum)[0] ?? ['', { sum: 0, steps: [] }]
  const slowest = most.steps.reduce((a, s) => !a || own(s) > own(a) ? s : a, null), guilty = failed || slowest
  const blamed = (s) => s.failed || (!failed && place(s) === where && own(s) * 5 > most.sum)
  const box = el('div', {})
  const draw = (all) => box.replaceChildren(...rows.filter(([s]) => all || !noise(s)).flatMap(([s, deep]) => {
    const bad = blamed(s), bar = el('i', { className: bad ? 'bad' : '' }); bar.style.left = s.from / Math.max(t.took, 1) * 100 + '%'; bar.style.width = Math.max(.25, s.took / Math.max(t.took, 1) * 100) + '%'
    const more = el('div', { className: 'detail', hidden: s !== guilty }, el('p', {}, `${s.kind} ${s.name}${s.peer ? ' to ' + s.peer : ''}. took ${ms(s.took)}, ${ms(own(s))} of it here.${s.version ? ' version ' + s.version + '.' : ''}`), s.error ? el('p', { className: 'hot' }, s.error) : '', el('dl', {}, ...s.attrs.flatMap((a) => [el('dt', {}, a.k), el('dd', {}, a.v)])))
    const row = el('button', { type: 'button', className: 'row', onclick: () => { more.hidden = !more.hidden; row.setAttribute('aria-expanded', !more.hidden) } },
      el('span', { style: `padding-left:${Math.min(deep, 14) * 14}px` }, el('span', { className: bad ? 'hot' : '' }, s.service), ' ', el('span', { className: 'gray' }, s.peer && s.kind === 'client' ? `${s.name} → ${s.peer}` : s.name)), el('span', { className: 'track' }, bar), el('span', { className: 'right soft' }, ms(s.took)))
    row.setAttribute('aria-expanded', !more.hidden)
    return [row, more]
  }))
  const hidden = rows.filter(([s]) => noise(s)).length
  const say = failed ? `it failed ${failed.kind === 'client' && failed.peer && !kids[failed.id]?.length ? `when ${failed.service} called ${failed.peer}` : `in ${failed.service}`}: ${failed.error}` : slowest ? `${where} took most of it: ${ms(most.sum)}.` : ''
  page.replaceChildren(el('h1', {}, rows[0] ? `${rows[0][0].service} ${rows[0][0].name}` : 'request'), el('p', { className: 'soft' }, `${when(t.at)}. ${ms(t.took)}, ${some(t.steps.length, 'step')}. ${say}`), box)
  if (hidden) { let all = false; const b = el('button', { type: 'button', className: 'hot', style: 'margin-top:16px', onclick: () => { all = !all; b.textContent = all ? 'hide small steps' : `show ${some(hidden, 'small step')}`; draw(all) } }, `show ${some(hidden, 'small step')}`); page.append(b) }
  draw(false)
}

const oops = (e) => $('page').replaceChildren(el('h1', {}, 'that did not work.'), el('p', { className: 'hot' }, e.message))

// ---------- moving about ----------

async function route() {
  const [, page = '', arg = ''] = location.hash.split('/'), here = page === ''
  $('now').hidden = !here; $('page').hidden = here
  for (const a of $('nav').children) a.toggleAttribute('aria-current', a.getAttribute('href') === '#/' + (['request', 'call', 'calls'].includes(page) ? 'requests' : page))
  document.body.classList.remove('with-editor')
  scrollTo(0, 0)
  if (here) { if (state) show(); wake(); return }
  $('page').replaceChildren(el('p', { className: 'soft' }, 'looking…'))
  const open = { request, call, calls, boards: dashboards, connect }[page] ?? requests
  await open(decodeURIComponent(arg)).catch(oops)
}
addEventListener('hashchange', route)

async function beat() {
  if (!document.hidden) {
    try { [state, linked, gates] = await Promise.all([ask('/api/state'), ask('/api/sources'), ask('/api/gateways')]); lost = false } catch { lost = true }
    if (state) { if (!$('now').hidden) show(); else $('pulse').textContent = lost ? 'the server is not answering' : `${some(state.per_minute, 'request')} a minute` }
    else $('pulse').replaceChildren(el('span', { className: 'hot' }, 'the server is not answering'))
    if (!lost) { keepFresh(); sources().catch(() => {}) }
  }
  setTimeout(beat, 2000)
}
addEventListener('visibilitychange', () => { if (!document.hidden) wake() })
route(); beat()
