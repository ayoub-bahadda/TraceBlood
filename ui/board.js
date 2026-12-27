'use strict'
// Dashboards: panels that each ask one question, drawn by hand so nothing is fetched from elsewhere.

const MEASURE = {
  count: ['number of calls', (v) => count(v)], cost: ['cost', (v) => money(v)], tokens: ['tokens', (v) => count(v)], input: ['tokens in', (v) => count(v)], output: ['tokens out', (v) => count(v)],
  failed: ['failures', (v) => count(v)], failed_share: ['share that failed', (v) => share(v)], p50: ['usual time (median)', (v) => ms(v)], p95: ['slow time (95%)', (v) => ms(v)], budget: ['budget used', (v) => share(v)],
}
const FIELD = { model: 'model', provider: 'provider', user: 'person', team: 'team', key: 'API key', service: 'service', name: 'request', error: 'error', result: 'result' }
const KIND = { lines: 'lines', bars: 'stacked bars', number: 'one number', ranking: 'ranking', list: 'list of calls' }
const ONLY_AI = ['cost', 'tokens', 'input', 'output', 'budget'], AI_FIELDS = ['model', 'provider', 'user', 'team', 'key']
const INK = ['#f0f0f0', '#e58a94', '#8f9aa6', '#c9a27e', '#a5485a', '#6f7f8f', '#d8c3b0', '#7a5560']
const RANGE = { '15m': 900, '1h': 3600, '6h': 21600, '24h': 86400, '7d': 604800, '30d': 2592000 }
const STEPS = [5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600, 7200, 10800, 21600, 43200, 86400]

const P = (title, kind, measure, by, w, h, more = {}) => ({ title, kind, source: 'calls', measure, by, filters: [], w, h, ...more })
const BUILT_IN = [
  { id: 'ai', name: 'AI usage', panels: [
    P('spent', 'number', 'cost', '', 3, 2), P('calls', 'number', 'count', '', 3, 2), P('tokens', 'number', 'tokens', '', 3, 2), P('failed', 'number', 'failed_share', '', 3, 2),
    P('cost by model', 'bars', 'cost', 'model', 8, 4), P('who spends', 'ranking', 'cost', 'user', 4, 4),
    P('answer time by model, 95% are faster', 'lines', 'p95', 'model', 6, 3), P('tokens by model', 'lines', 'tokens', 'model', 6, 3),
    P('teams', 'ranking', 'cost', 'team', 4, 3), P('API keys, budget used', 'ranking', 'budget', 'key', 4, 3), P('why calls fail', 'ranking', 'count', 'error', 4, 3, { filters: [{ k: 'result', v: 'failed' }] }),
    P('latest calls', 'list', 'count', '', 12, 4)] },
  { id: 'requests', name: 'Requests', panels: [
    P('requests', 'number', 'count', '', 4, 2, { source: 'requests' }), P('time, 95% are faster', 'number', 'p95', '', 4, 2, { source: 'requests' }), P('failed', 'number', 'failed_share', '', 4, 2, { source: 'requests' }),
    P('requests by kind', 'bars', 'count', 'name', 8, 4, { source: 'requests' }), P('slowest kinds', 'ranking', 'p95', 'name', 4, 4, { source: 'requests' }),
    P('share that failed', 'lines', 'failed_share', 'name', 6, 3, { source: 'requests' }), P('why requests fail', 'ranking', 'count', 'error', 6, 3, { source: 'requests', filters: [{ k: 'result', v: 'failed' }] }),
    P('latest failures', 'list', 'count', '', 12, 3, { source: 'requests', filters: [{ k: 'result', v: 'failed' }] })] },
]

const count = (n) => n < 10000 ? n.toLocaleString('en') : n < 1e6 ? +(n / 1e3).toFixed(n < 1e5 ? 1 : 0) + 'k' : n < 1e9 ? +(n / 1e6).toFixed(n < 1e8 ? 1 : 0) + 'M' : +(n / 1e9).toFixed(1) + 'B'
const money = (n) => { const d = n / 1e9; return !d ? '$0' : d < 1e-4 ? '<$0.0001' : d < .01 ? '$' + d.toFixed(4) : d < 1000 ? '$' + d.toFixed(2) : '$' + Math.round(d).toLocaleString('en') }
const share = (n) => +(n / 100).toFixed(n < 1000 ? 1 : 0) + '%'
const long = (s) => s < 3600 ? s / 60 + ' min' : s < 86400 ? (s === 3600 ? 'hour' : s / 3600 + ' h') : s === 86400 ? 'day' : s / 86400 + ' days'

/** A name keeps its colour in every panel. */
const inks = {}
const ink = (l) => l.name === 'other' ? '#5a5a5a' : inks[l.name] ??= INK[Object.keys(inks).length % INK.length]

function svg(tag, props = {}, ...kids) {
  const e = document.createElementNS('http://www.w3.org/2000/svg', tag)
  for (const [k, v] of Object.entries(props)) e.setAttribute(k, v)
  e.append(...kids)
  return e
}

// ---------- asking ----------

let range = localStorage.getItem('range') in RANGE ? localStorage.getItem('range') : '1h', narrow = []

/** The period on screen. It ends with the step that is still filling up, so numbers don't jump about. */
function period() {
  const secs = RANGE[range], step = STEPS.find((s) => secs / s <= 72) * 1000, to = Math.ceil(Date.now() / step) * step
  return { from: to - secs * 1000, to, step }
}
/** A dashboard-wide filter only narrows panels that know about it. */
const filters = (p) => [...p.filters, ...narrow.filter((n) => p.source === 'calls' || !AI_FIELDS.includes(n.k))]
function query(path, p, more = {}) {
  const q = new URLSearchParams({ source: p.source, measure: p.measure, by: p.by, ...period(), ...more })
  for (const f of filters(p)) q.append('is', f.k + ':' + f.v)
  return ask(path + '?' + q)
}

// ---------- drawing ----------

const nice = (top) => { if (top <= 0) return 1; const e = 10 ** Math.floor(Math.log10(top)); return [1, 1.5, 2, 3, 4, 5, 6, 8, 10].find((m) => m * e >= top) * e }
const tick = (t, step) => { const d = new Date(t); return RANGE[range] > 86400 ? d.toLocaleDateString([], { month: 'short', day: 'numeric' }) : d.toLocaleTimeString([], step < 60000 && RANGE[range] < 900 ? {} : { hour: '2-digit', minute: '2-digit' }) }

/** Lines or stacked bars, with the values under the pointer written out. */
function chart(box, p, a, when) {
  const W = box.clientWidth, H = box.clientHeight, say = MEASURE[p.measure][1], left = 58, right = 8, foot = 20, w = W - left - right, h = H - foot - 8
  if (w < 40 || h < 30) return
  const n = Math.round((when.to - when.from) / when.step), stacked = p.kind === 'bars', x = (i) => left + (stacked ? (i + .5) : i) / Math.max(stacked ? n : n - 1, 1) * w
  const sums = Array.from({ length: n }, (_, i) => a.lines.reduce((s, l) => s + (l.values[i] ?? 0), 0))
  const top = nice(stacked ? Math.max(...sums, 0) : Math.max(0, ...a.lines.flatMap((l) => l.values.map((v) => v ?? 0)))), y = (v) => 8 + h - v / top * h
  const s = svg('svg', { width: W, height: H, role: 'img', 'aria-label': `${p.title}: ${a.lines.map((l) => `${l.name || 'all'} ${l.total == null ? 'nothing' : say(l.total)}`).join(', ')}` })
  const real = a.lines.some((l) => l.values.some(Boolean))
  for (const part of real ? [0, .5, 1] : [0]) s.append(svg('line', { x1: left, x2: W - right, y1: y(top * part), y2: y(top * part), stroke: '#262626' }), svg('text', { x: left - 9, y: y(top * part) + 4, 'text-anchor': 'end' }, say(top * part)))
  const each = Math.max(1, Math.ceil(n / Math.max(2, Math.floor(w / 95))))
  for (let i = Math.floor(each / 2); i < n; i += each) s.append(svg('text', { x: x(i), y: H - 3, 'text-anchor': 'middle' }, tick(when.from + i * when.step, when.step)))
  if (stacked) {
    const wide = Math.max(1, w / n - Math.min(3, w / n * .25)), base = Array(n).fill(0)
    a.lines.forEach((l) => { let d = ''; l.values.forEach((v, i) => { if (v) { const y1 = y(base[i]), y2 = y(base[i] += v); d += `M${(x(i) - wide / 2).toFixed(1)} ${y1.toFixed(1)}h${wide.toFixed(1)}V${y2.toFixed(1)}h${(-wide).toFixed(1)}z` } }); s.append(svg('path', { d, fill: ink(l) })) })
  } else a.lines.forEach((l) => {
    // A gap stays a gap; a single point between gaps gets a dot, or it would not show.
    let d = '', open = false
    l.values.forEach((v, i) => { if (v == null) { open = false; return } if (!open && l.values[i + 1] == null) s.append(svg('circle', { cx: x(i), cy: y(v), r: 2, fill: ink(l) })); d += `${open ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`; open = true })
    s.append(svg('path', { d, fill: 'none', stroke: ink(l), 'stroke-width': 1.6, 'stroke-linejoin': 'round' }))
  })
  const mark = svg('line', { y1: 8, y2: 8 + h, stroke: '#777', visibility: 'hidden' }), tip = el('div', { className: 'tip', hidden: true })
  s.append(mark)
  s.addEventListener('pointermove', (e) => {
    const at = clamp(Math.round((e.clientX - s.getBoundingClientRect().left - left) / w * (stacked ? n : n - 1) - (stacked ? .5 : 0)), 0, n - 1)
    mark.setAttribute('x1', x(at)); mark.setAttribute('x2', x(at)); mark.setAttribute('visibility', 'visible')
    const rows = a.lines.map((l) => [l.name || 'all', l.values[at], ink(l)]).filter((r) => r[1]).sort((q, r) => r[1] - q[1])
    tip.replaceChildren(el('p', { className: 'gray' }, when.step >= 86400000 ? tick(when.from + at * when.step, when.step) : new Date(when.from + at * when.step).toLocaleString([], { weekday: RANGE[range] > 86400 ? 'short' : undefined, hour: '2-digit', minute: '2-digit', second: when.step < 60000 ? '2-digit' : undefined })),
      ...(rows.length ? rows.map(([name, v, colour]) => el('p', {}, el('i', { style: 'background:' + colour }), el('span', {}, name), el('b', {}, say(v)))) : [el('p', { className: 'gray' }, 'nothing')]))
    tip.hidden = false
    tip.style.left = clamp(x(at) + 14 + tip.offsetWidth > W ? x(at) - tip.offsetWidth - 14 : x(at) + 14, 0, Math.max(0, W - tip.offsetWidth)) + 'px'
  })
  s.addEventListener('pointerleave', () => { tip.hidden = true; mark.setAttribute('visibility', 'hidden') })
  box.replaceChildren(s, tip)
}

function legend(p, a) {
  if (!p.by || !a.lines.length) return ''
  return el('div', { className: 'legend' }, ...a.lines.map((l) => el('button', { type: 'button', title: 'show only this', disabled: l.name === 'other', onclick: () => only(p.by, l.name) }, el('i', { style: 'background:' + ink(l) }), l.name, ' ', el('span', { className: 'gray' }, l.total == null ? '' : MEASURE[p.measure][1](l.total)))))
}

function number(p, a) {
  const say = MEASURE[p.measure][1], v = a.total
  const change = v == null || a.was == null ? '' : a.was === 0 ? (v ? 'none the ' + long(RANGE[range]) + ' before' : '') : v === a.was ? 'same as before' : `${v > a.was ? '+' : '−'}${Math.abs(v / a.was - 1) >= 10 ? '×' + Math.round(v / a.was) : Math.round(Math.abs(v / a.was - 1) * 100) + '%'} on the ${long(RANGE[range])} before`
  const vals = a.lines[0]?.values.map((x) => x ?? 0) ?? [], top = Math.max(1, ...vals)
  const spark = svg('svg', { viewBox: '0 0 100 24', preserveAspectRatio: 'none', 'aria-hidden': 'true' }, svg('path', { d: vals.length ? 'M' + vals.map((x, i) => `${(i / Math.max(vals.length - 1, 1) * 100).toFixed(2)} ${(23 - x / top * 21).toFixed(2)}`).join('L') : '', fill: 'none', stroke: '#8a8a8a', 'stroke-width': 1.2, 'vector-effect': 'non-scaling-stroke' }))
  const note = p.measure === 'cost' && a.unpriced ? `${count(a.unpriced)} calls have no known price` : change
  return el('div', { className: 'big' }, el('b', {}, v == null ? 'none' : say(v)), el('span', { className: 'gray' }, note), spark)
}

function ranking(p, a) {
  const say = MEASURE[p.measure][1], top = p.measure === 'budget' || p.measure === 'failed_share' ? 10000 : Math.max(1, ...a.lines.map((l) => l.total ?? 0)), rows = a.lines.filter((l) => l.total != null && (l.total || p.measure === 'count'))
  if (!rows.length) return empty(p.measure === 'budget' && a.count ? 'no key has a budget.' : null)
  return el('div', { className: 'ranking' }, ...rows.map((l) => {
    const bar = el('i', { className: p.measure === 'budget' && l.total >= 9000 ? 'bad' : '' }); bar.style.width = Math.min(100, l.total / top * 100) + '%'
    return el('button', { type: 'button', disabled: l.name === 'other' || !p.by, title: 'show only this', onclick: () => only(p.by, l.name) }, el('span', {}, l.name || 'all'), el('b', {}, say(l.total)), el('span', { className: 'track' }, bar))
  }))
}

function records(p, rows) {
  if (!rows.length) return empty()
  const ai = p.source === 'calls', head = ai ? ['time', 'person', 'model', 'key', 'tokens', 'cost', 'took'] : ['time', 'request', 'why', 'took']
  return el('div', { className: 'records' }, el('table', {}, el('thead', {}, el('tr', {}, ...head.map((h) => el('th', { scope: 'col' }, h)))), el('tbody', {}, ...rows.map((r) => {
    const at = el('a', { href: ai ? callLink(r) : '#/request/' + r.trace }, when(r.at / 1e6))
    return el('tr', {}, ...(ai ? [at, r.user || 'not set', el('span', {}, r.model, r.failed ? el('span', { className: 'hot', title: r.error }, '  ' + (r.error || 'failed')) : r.hit ? el('span', { className: 'gray' }, '  cached') : ''), r.key || 'not set', r.failed ? '' : `${count(r.input)} → ${count(r.output)}`, r.failed ? '' : r.priced ? money(r.cost) : 'unknown', ms(r.took / 1e3)]
      : [at, el('span', {}, r.service, ' ', el('span', { className: 'gray' }, r.name)), el('span', { className: 'hot' }, r.error), ms(r.took / 1e3)]).map((c) => el('td', {}, c)))
  }))))
}

const empty = (why) => el('p', { className: 'empty gray' }, why || 'nothing in this time.')
const only = (k, v) => { if (!narrow.some((n) => n.k === k)) { narrow.push({ k, v }); bar(); refresh() } }

// ---------- the page ----------

let boards = [], board = null, draft = null, editing = -1, slow = 0, asked = 0
const cards = []
const current = () => draft || board
const built = (id) => BUILT_IN.find((b) => b.id === id)

async function loadBoards() {
  const mine = await ask('/api/dashboards')
  boards = [...BUILT_IN.map((b) => mine.find((m) => m.id === b.id) || b), ...mine.filter((m) => !built(m.id)).sort((a, b) => a.name < b.name ? -1 : 1)]
}

async function dashboards(id) {
  await loadBoards()
  board = boards.find((b) => b.id === (id || localStorage.getItem('board'))) || boards[0]
  localStorage.setItem('board', board.id); draft = null; editing = -1
  $('page').replaceChildren(el('div', { id: 'bar' }), el('div', { id: 'narrow' }), el('div', { id: 'grid' }), el('div', { id: 'editor', hidden: true }))
  bar(); grid()
}

function bar() {
  const pick = el('select', { 'aria-label': 'Dashboard', disabled: !!draft, onchange: (e) => { if (e.target.value === '+') { fresh(); return } location.hash = '#/boards/' + e.target.value } }, ...boards.map((b) => el('option', { value: b.id, selected: b.id === board.id }, b.name)), el('option', { value: '+' }, 'new dashboard…'))
  const times = el('div', { className: 'tabs', role: 'group' }, ...Object.keys(RANGE).map((r) => el('button', { type: 'button', 'aria-selected': r === range, onclick: () => { range = r; localStorage.setItem('range', r); bar(); refresh() } }, r)))
  const act = (name, fn, hot) => el('button', { type: 'button', className: hot ? 'act hot' : 'act', onclick: fn }, name)
  const title = draft ? el('input', { value: draft.name, maxLength: 80, 'aria-label': 'Name of the dashboard', oninput: (e) => { draft.name = e.target.value } }) : pick
  $('bar').replaceChildren(title, times, el('div', { className: 'acts' }, ...(draft
    ? [act('add a panel', add), act('cancel', () => { const unsaved = !boards.includes(board); draft = null; editing = -1; if (unsaved) board = boards[0]; bar(); grid(); edit(-1) }), ...(boards.includes(board) && board !== built(board.id) ? [act(built(board.id) ? 'back to the original' : 'delete', drop)] : []), act('save', save, true)]
    : [act('edit', () => { draft = structuredClone(board); bar(); grid() })])))
  $('narrow').replaceChildren(...(narrow.length ? [el('span', { className: 'gray' }, 'only '), ...narrow.map((n) => el('button', { type: 'button', className: 'chip', title: 'remove', 'aria-label': `remove filter ${FIELD[n.k]} ${n.v}`, onclick: () => { narrow = narrow.filter((x) => x !== n); bar(); refresh() } }, FIELD[n.k] + ': ', el('b', {}, n.v), ' ×'))] : []))
}

function grid() {
  cards.length = 0
  $('grid').classList.toggle('editing', !!draft)
  $('grid').replaceChildren(...current().panels.map((p, i) => card(p, i)))
  if (!current().panels.length) $('grid').append(el('p', { className: 'soft', style: 'grid-column:1/-1' }, draft ? 'empty. add a panel to begin.' : 'this dashboard has no panels.'))
  refresh()
}

function card(p, i) {
  const body = el('div', { className: 'body' }), foot = el('div', {}), box = el('section', { className: 'panel' + (i === editing ? ' picked' : '') }), c = { p, body, foot, box, answer: null, seq: 0 }
  box.style.setProperty('--w', p.w); box.style.setProperty('--h', p.h)
  box.append(el('header', {}, el('h2', {}, p.title || 'no title'), ...(draft ? [
    el('button', { type: 'button', 'aria-label': 'move earlier', disabled: !i, onclick: () => move(i, i - 1) }, '←'), el('button', { type: 'button', 'aria-label': 'move later', disabled: i === current().panels.length - 1, onclick: () => move(i, i + 1) }, '→'),
    el('button', { type: 'button', onclick: () => edit(i) }, 'edit'), el('button', { type: 'button', 'aria-label': 'remove ' + p.title, onclick: () => { draft.panels.splice(i, 1); edit(-1) } }, '×')] : [])), body, foot)
  if (draft) { hold(box.querySelector('header'), i); const corner = el('span', { className: 'corner', title: 'drag to resize' }); size_by(corner, p, box, c); box.append(corner) }
  cards.push(c)
  return box
}

const move = (from, to) => { const [p] = draft.panels.splice(from, 1); draft.panels.splice(to, 0, p); if (editing === from) editing = to; grid() }

/** Drags a panel by its title to another panel's place. */
function hold(handle, i) {
  handle.addEventListener('pointerdown', (e) => {
    if (e.target.closest('button') || e.button) return
    e.preventDefault(); handle.setPointerCapture(e.pointerId); cards[i].box.classList.add('held')
    let to = i
    const over = (m) => { const k = cards.findIndex((c) => { const r = c.box.getBoundingClientRect(); return m.clientX >= r.left && m.clientX <= r.right && m.clientY >= r.top && m.clientY <= r.bottom }); if (k >= 0) { to = k; cards.forEach((c, q) => c.box.classList.toggle('target', q === k && k !== i)) } }
    const end = () => { handle.removeEventListener('pointermove', over); cards.forEach((c) => c.box.classList.remove('held', 'target')); if (to !== i) move(i, to) }
    handle.addEventListener('pointermove', over); handle.addEventListener('pointerup', end, { once: true }); handle.addEventListener('pointercancel', () => { to = i; end() }, { once: true })
  })
}

function size_by(corner, p, box, c) {
  corner.addEventListener('pointerdown', (e) => {
    e.preventDefault(); corner.setPointerCapture(e.pointerId)
    const g = $('grid'), col = (g.clientWidth + 14) / 12, r = box.getBoundingClientRect()
    const go = (m) => { p.w = clamp(Math.round((m.clientX - r.left + 14) / col), 2, 12); p.h = clamp(Math.round((m.clientY - r.top + 14) / 90), 1, 8); box.style.setProperty('--w', p.w); box.style.setProperty('--h', p.h); paint(c) }
    corner.addEventListener('pointermove', go); corner.addEventListener('pointerup', () => { corner.removeEventListener('pointermove', go); cards.forEach(paint) }, { once: true })
  })
}

/** Asks again for one panel. A slower, older answer never replaces a newer one. */
async function load(c) {
  const seq = ++c.seq
  try {
    const when = period(), a = c.p.kind === 'list' ? await query('/api/records', c.p, { limit: c.p.h * 14 }) : await query('/api/query', c.p, { lines: c.p.kind === 'ranking' ? 20 : 8 })
    if (seq !== c.seq) return
    c.answer = a; c.when = when; c.wrong = ''
  } catch (e) { if (seq !== c.seq) return; c.wrong = e.message }
  paint(c)
}

function paint(c) {
  const { p, body, foot, answer: a } = c
  c.box.classList.toggle('stale', !!c.wrong && !!a)
  if (!a) { if (c.wrong) body.replaceChildren(el('p', { className: 'empty hot' }, c.wrong)); return }
  const at = body.firstElementChild?.scrollTop
  foot.replaceChildren(p.kind === 'lines' || p.kind === 'bars' ? legend(p, a) : '')
  if (p.kind === 'list') body.replaceChildren(records(p, a))
  else if (p.kind === 'number') body.replaceChildren(number(p, a))
  else if (p.kind === 'ranking') body.replaceChildren(ranking(p, a))
  else if (!a.count) body.replaceChildren(empty())
  else if (!body.matches(':hover') || !body.querySelector('.tip')) chart(body, p, a, c.when)
  if (at && body.firstElementChild) body.firstElementChild.scrollTop = at
}

const refresh = () => { asked = Date.now(); for (const c of cards) load(c) }
/** Called every two seconds. Long periods change slowly, so they are asked for less often. */
const keepFresh = () => { if (board && $('grid') && Date.now() - asked >= (RANGE[range] > 21600 ? 30000 : 4000)) refresh() }
addEventListener('resize', () => { clearTimeout(slow); slow = setTimeout(() => cards.forEach(paint), 120) })

// ---------- changing them ----------

const fresh = () => { board = { id: 'new', name: 'my dashboard', panels: [] }; draft = structuredClone(board); editing = -1; bar(); grid() }
const add = () => { draft.panels.push(P('cost by model', 'lines', 'cost', 'model', 6, 3)); edit(draft.panels.length - 1); cards.at(-1).box.scrollIntoView({ block: 'center' }) }

async function send(method, path, body) {
  const r = await fetch(path, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body && JSON.stringify(body) })
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).message || 'the server said ' + r.status)
  return r.json()
}
const failed = (e) => $('narrow').replaceChildren(el('span', { className: 'hot', role: 'alert' }, 'not saved: ' + e.message))

async function save() {
  try {
    if (board.id === 'new') { const base = draft.name.toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50) || 'board'; let id = base; for (let i = 2; id === 'new' || boards.some((b) => b.id === id); i++) id = `${base}-${i}`; draft.id = id }
    const saved = await send('PUT', '/api/dashboards', draft)
    if (location.hash === '#/boards/' + saved.id) await dashboards(saved.id); else location.hash = '#/boards/' + saved.id
  } catch (e) { failed(e) }
}
async function drop() {
  if (!confirm(built(board.id) ? 'Undo all changes to this dashboard?' : `Delete "${board.name}"?`)) return
  try { await send('DELETE', '/api/dashboards/' + board.id); const next = built(board.id) ? board.id : 'ai'; if (location.hash === '#/boards/' + next) await dashboards(next); else location.hash = '#/boards/' + next } catch (e) { failed(e) }
}

/** Opens the editor for panel `i`; -1 closes it. What it changes shows at once in the panel itself. */
function edit(i) {
  editing = i
  grid()
  const box = $('editor'), p = draft?.panels[i]
  box.hidden = !p; document.body.classList.toggle('with-editor', !!p)
  if (!p) return
  const again = () => { const c = cards[i]; c.answer = null; c.box.querySelector('h2').textContent = p.title || 'no title'; load(c) }
  const choose = (label, key, options, then) => el('label', {}, label, el('select', { onchange: (e) => { p[key] = e.target.value; then?.(); edit(i) } }, ...Object.entries(options).map(([v, t]) => el('option', { value: v, selected: p[key] === v }, t))))
  const ai = p.source === 'calls', allowed = (o, not) => Object.fromEntries(Object.entries(o).filter(([k]) => ai || !not.includes(k)))
  const fields = allowed(FIELD, AI_FIELDS), measures = Object.fromEntries(Object.entries(allowed(MEASURE, ONLY_AI)).map(([k, v]) => [k, v[0]]))
  const title = el('input', { value: p.title, maxLength: 120, oninput: (e) => { p.title = e.target.value; cards[i].box.querySelector('h2').textContent = p.title || 'no title' } })
  const rows = p.filters.map((f, k) => {
    const list = el('datalist', { id: 'values' + k }), value = el('input', { value: f.v, placeholder: 'any', 'aria-label': 'value', onchange: (e) => { f.v = e.target.value; again() } })
    value.setAttribute('list', 'values' + k)
    query('/api/query', { source: p.source, measure: 'count', by: f.k, filters: [] }, { lines: 50 }).then((a) => list.append(...a.lines.filter((l) => l.name !== 'other').map((l) => el('option', { value: l.name })))).catch(() => {})
    return el('div', { className: 'filter' }, el('select', { 'aria-label': 'field', onchange: (e) => { f.k = e.target.value; f.v = ''; edit(i) } }, ...Object.entries(fields).map(([v, t]) => el('option', { value: v, selected: f.k === v }, t))), value, list, el('button', { type: 'button', 'aria-label': 'remove filter', onclick: () => { p.filters.splice(k, 1); edit(i) } }, '×'))
  })
  box.replaceChildren(el('header', {}, el('h2', {}, 'panel'), el('button', { type: 'button', onclick: () => edit(-1) }, 'done')),
    el('label', {}, 'title', title), choose('about', 'source', { calls: 'AI calls', requests: 'requests' }, () => { if (p.source === 'requests') { if (ONLY_AI.includes(p.measure)) p.measure = 'count'; if (AI_FIELDS.includes(p.by)) p.by = ''; p.filters = p.filters.filter((f) => !AI_FIELDS.includes(f.k)) } }),
    choose('show as', 'kind', KIND, () => { if (p.kind === 'ranking' && !p.by) p.by = ai ? 'model' : 'name' }),
    ...(p.kind === 'list' ? [] : [choose('measure', 'measure', measures), ...(p.kind === 'number' ? [] : [choose('split by', 'by', { '': 'nothing', ...fields })])]),
    el('p', { className: 'gray' }, 'only where'), ...rows, el('button', { type: 'button', className: 'hot', onclick: () => { p.filters.push({ k: ai ? 'model' : 'service', v: '' }); edit(i) } }, 'add a filter'))
  if (p.kind === 'number' && p.by) p.by = ''
}

// ---------- connecting ----------

const MASTER = `curl "$GATEWAY/user/new" -H "Authorization: Bearer $MASTER_KEY" -H 'Content-Type: application/json' \\
  -d '{"user_id": "traceblood-viewer", "user_role": "proxy_admin_viewer", "auto_create_key": false}'
curl "$GATEWAY/key/generate" -H "Authorization: Bearer $MASTER_KEY" -H 'Content-Type: application/json' \\
  -d '{"user_id": "traceblood-viewer", "key_alias": "traceblood-readonly", "models": ["no-default-models"], "max_budget": 0, "allowed_routes": ["/spend/logs/v2"]}'`

async function connect() {
  const page = $('page'), body = el('div', { className: 'way' }), t = el('div', { className: 'tabs' }), here = location.origin.replace('localhost', '127.0.0.1')
  const code = (text) => el('pre', {}, text, el('button', { type: 'button', className: 'copy', onclick: (e) => { navigator.clipboard?.writeText(text); e.target.textContent = 'copied' } }, 'copy'))
  const more = (title, ...kids) => el('details', {}, el('summary', {}, title), ...kids)
  const gateway = () => {
    const url = el('input', { name: 'url', placeholder: 'https://litellm.example.com', required: true, autocomplete: 'off', spellcheck: false }), secret = el('input', { name: 'secret', type: 'password', placeholder: 'sk-…', required: true, autocomplete: 'off' })
    const name = el('input', { name: 'name', placeholder: 'litellm', maxLength: 60, autocomplete: 'off' }), said = el('p', { className: 'soft', role: 'status' }), go = el('button', { className: 'go' }, 'connect')
    const add = async (e) => {
      e.preventDefault(); go.disabled = true
      try {
        const as = await send('POST', '/api/gateways', { url: url.value, secret: secret.value, name: name.value })
        secret.value = ''; said.className = 'soft'; said.textContent = `added ${as}. how it goes is below.`; await sources()
      } catch (x) { said.className = 'hot'; said.textContent = x.message + '.' }
      go.disabled = false
    }
    return [el('form', { className: 'gate', onsubmit: add }, el('label', {}, 'address', url), el('label', {}, 'key', secret), el('label', {}, 'name, if you like', name), go), said,
      el('p', { className: 'gray' }, 'TraceBlood reads the last 30 days, then new calls every ten seconds. the key is kept in a file only you can read. it is never shown again, and only sent to this address.'),
      more('which key?', el('p', { className: 'soft' }, 'one that may see spend logs. best is a key that can do nothing else. whoever runs the gateway can make one:'), code(MASTER)),
      more('it runs on this computer', el('p', { className: 'soft' }, 'then it can send its calls itself, and TraceBlood can also say why the gateway got slow. do this instead of the form, or calls count twice. in its config.yaml:'), code('litellm_settings:\n  callbacks: ["otel"]'), el('p', { className: 'soft' }, 'and start it with:'), code(`OTEL_EXPORTER=http/protobuf \\\nOTEL_ENDPOINT=${here}/v1/traces \\\nlitellm --config config.yaml`), el('p', { className: 'gray' }, 'in Docker, write host.docker.internal instead of 127.0.0.1.'))]
  }
  const ways = {
    'LiteLLM': gateway,
    'a Python app': () => [el('p', { className: 'soft' }, 'put this in front of the command that starts it:'), code(`traceblood run${location.port === '4318' ? '' : ' --to ' + here} -- python app.py`), el('p', { className: 'gray' }, 'nothing in the app changes. its requests, databases and AI calls show up on the map and here. AI calls are seen when the app uses the libraries of OpenAI or Anthropic. their cost is only known through LiteLLM.')],
    'anything else': () => [el('p', { className: 'soft' }, 'whatever sends OpenTelemetry traces over HTTP as protobuf:'), code(`OTEL_EXPORTER_OTLP_PROTOCOL=http/protobuf\nOTEL_EXPORTER_OTLP_ENDPOINT=${here}`), el('p', { className: 'gray' }, 'prompts and answers are dropped on arrival. only who, what, when, how much and what went wrong is kept.')],
  }
  page.replaceChildren(el('h1', {}, 'connect'), t, body, el('h2', { style: 'margin:44px 0 10px' }, 'connected'), el('div', { id: 'seen' }))
  tabs(t, Object.keys(ways), (i) => body.replaceChildren(...Object.values(ways)[i]()))
  await sources()
}

const HOW = {
  reading: (g) => [`reading the past${g.upto ? ', at ' + when(g.upto) : ''}`, 'soft'],
  connected: (g) => [`connected. asked ${span(g.upto, Date.now())} ago`, 'soft'],
  trouble: (g) => [g.said + '. trying again', 'hot'],
}

async function sources() {
  if (!$('seen')) return
  const [list, gates] = await Promise.all([ask('/api/sources'), ask('/api/gateways')])
  const much = (s) => [s?.requests ? some(s.requests, 'request') : '', s?.calls ? some(s.calls, 'AI call') : ''].filter(Boolean).join(', ')
  const drop = async (g) => { if (confirm(`Stop asking ${g.name}? Its key is deleted. The calls already here stay.`)) { await send('DELETE', '/api/gateways/' + encodeURIComponent(g.name)); await sources() } }
  const rows = gates.map((g) => { const [say, how] = HOW[g.state](g), s = list.find((x) => x.service === g.name)
    return el('p', { className: 'source' }, el('span', { className: 'white' }, g.name), el('span', {}, el('span', { className: how }, say), el('br'), el('span', { className: 'gray' }, [g.url, much(s)].filter(Boolean).join(', '))), el('button', { type: 'button', className: 'act', onclick: () => drop(g).catch(oops) }, 'remove')) })
  rows.push(...list.filter((s) => !gates.some((g) => g.name === s.service)).map((s) => el('p', { className: 'source' }, el('span', { className: Date.now() - s.last < 60000 ? 'white' : 'gray' }, s.service), el('span', { className: 'gray' }, much(s)), el('span', { className: 'gray' }, 'last ' + span(s.last, Date.now()) + ' ago'))))
  // Drawn only when something changed, so a button isn't replaced under the pointer.
  const seen = $('seen'), now = rows.map((r) => r.textContent).join('\n')
  if (!seen || seen.dataset.now === now) return
  seen.dataset.now = now
  seen.replaceChildren(...(rows.length ? rows : [el('p', { className: 'soft' }, 'nothing yet. this page notices by itself.')]))
}
