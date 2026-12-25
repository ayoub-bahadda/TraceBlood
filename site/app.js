'use strict'
// Ordered dots, for the bars.
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5]

// ---------- the heart at the top ----------
{
  const box = $('blood'), o = organ(box), aim = { x: 0, y: 0 }, lean = { x: 0, y: 0 }
  addEventListener('pointermove', (e) => { aim.x = e.clientX / innerWidth * 2 - 1; aim.y = e.clientY / innerHeight * 2 - 1 }, { passive: true })
  // Everything in heart sizes from its middle: the chambers, then the great vessels leaving the top.
  const CHAMBERS = [[.04, .10, .80, 0], [-.30, .56, .52, .05], [-.52, .92, .24, .08], [-.50, -.38, .44, .9], [.52, -.40, .47, .86]]
  const VESSELS = [ // from, two bends, to, thickness at each end, busy
    [[-.12, -.50], [-.10, -1.75], [.95, -1.95], [1.25, -.95], .30, .21, 1], [[1.25, -.95], [1.45, -.20], [1.30, 1.10], [1.62, 2.60], .21, .15, 1],
    [[.22, -.45], [.10, -1.35], [-.95, -1.28], [-3.70, -1.95], .25, .09, 1], [[.02, -1.30], [-.02, -1.80], [-.20, -2.10], [-.22, -2.90], .12, .08, 1],
    [[.52, -1.52], [.56, -1.90], [.74, -2.20], [.78, -2.90], .11, .08, 0], [[.70, -.42], [1.30, -.55], [1.70, -.62], [2.60, -.42], .17, .09, 0],
    [[-.60, -.40], [-1.10, -.50], [-1.60, -.66], [-3.40, -.20], .15, .04, 0]]
  const curve = ([a, b, c, d], n = 14) => Array.from({ length: n + 1 }, (_, i) => { const t = i / n, k = 1 - t; return [0, 1].map((x) => k * k * k * a[x] + 3 * k * k * t * b[x] + 3 * k * t * t * c[x] + t * t * t * d[x]) })
  const LINES = VESSELS.map((v) => curve(v))
  animate(box, (t) => {
    o.fit()
    lean.x += (aim.x - lean.x) * .06; lean.y += (aim.y - lean.y) * .06
    const u = calm.matches ? .5 : t / 1.25 % 1, R = Math.min(o.w * .19, o.h * .215), x = o.w * .62, y = o.h * .55
    // What is further from the middle leans further, which gives it depth.
    const put = ([a, b]) => { const far = 8 + 7 * Math.hypot(a, b); return [x + a * R + lean.x * far, y + b * R + lean.y * far] }
    // The upper chambers beat just before the lower ones.
    const bulbs = CHAMBERS.map(([a, b, r, early]) => [...put([a, b]), R * r * (1 + .045 * thump((u + (early > .5 ? .1 : 0)) % 1)), 1, 0])
    const vessels = VESSELS.map(([, , , , from, to, busy], k) => ({ pts: LINES[k].map(put), r: [R * from, R * to], heat: busy, soft: R * .22 }))
    o.draw(bulbs, vessels, u)
    vessels.forEach((v, k) => {
      const n = v.heat ? (k < 3 ? 26 : 9) : 4
      for (let i = 0; i < n; i++) {
        const p = (chance(i, k) + t * (.10 + .05 * chance(i, k + 9))) % 1, [cx, cy, dx, dy] = o.along(v.pts, p), side = (chance(i, k + 20) - .5) * 1.3 * (v.r[0] + (v.r[1] - v.r[0]) * p)
        o.cell(cx - dy * side, cy + dx * side, 2.5 + 1.8 * chance(i, k + 30), t * (.6 + chance(i, k)) + i, v.heat, .9)
      }
    })
    CHAMBERS.forEach((c, k) => {
      const [cx, cy, r] = bulbs[k]
      for (let i = 0; i < 30 * c[2]; i++) { const a = i * 2.4 + t * (.12 + .2 * chance(i, k)), d = r * .8 * Math.sqrt(chance(i, k + 40)); o.cell(cx + Math.cos(a) * d, cy + Math.sin(a) * d, 2.4 + 2 * chance(i, k + 50), t * .7 + i, true, .6) }
    })
  })
}

// ---------- the incident ----------
// x, y as shares of the picture, and size.
const NODES = { web: [.10, .47, 58], checkout: [.34, .47, 19], stock: [.60, .13, 14], payments: [.60, .45, 14], assistant: [.60, .79, 14], postgres: [.89, .28, 21], model: [.89, .79, 21] }
const CALLS = [['web', 'checkout'], ['checkout', 'stock'], ['checkout', 'payments'], ['checkout', 'assistant'], ['stock', 'postgres'], ['payments', 'postgres'], ['assistant', 'model']]
// 95th percentile in ms, errors in %: normal, then per fault only what differs.
const NORMAL = { web: [190, .1], checkout: [170, .1], stock: [24, 0], payments: [60, .1], assistant: [840, .2], postgres: [12, 0], model: [790, .2] }
const FAULTS = [
  { tab: 'slow database', story: 'checkout became slow at 14:02. requests pile up behind a clot.', cause: 'postgres', path: ['web', 'checkout', 'stock', 'payments', 'postgres'], sure: 'high', ill: 'clot',
    now: { web: [2400, .3], checkout: [2310, .3], stock: [1930, 0], payments: [320, .1], postgres: [1900, 0] },
    title: 'postgres is answering slowly. checkout is only waiting for it.',
    why: ['postgres went from 12 ms to 1,900 ms at 14:02, before anything else changed.', 'both services that call it slowed down. those that don\'t, did not.', '93% of a slow checkout is spent inside postgres.'],
    out: ['a deploy: none in the last six hours.', 'checkout itself: its own work still takes 42 ms.', 'more traffic: the same as last hour.'] },
  { tab: 'bad deploy', story: 'four in ten payments fail. they burst where they break.', cause: 'payments', path: ['web', 'checkout', 'payments'], sure: 'high', ill: 'burst',
    now: { web: [180, 38], checkout: [160, 38], payments: [31, 41] },
    title: 'payments 2.3.1 is broken. it was deployed 40 seconds earlier.',
    why: ['errors went from 0.1% to 41% within a minute of the deploy.', 'a log line that never appeared before: KeyError: \'currency\'.', 'the instances still on 2.3.0 are healthy.'],
    out: ['postgres: still 12 ms, no errors.', 'checkout: it only passes the failure on.'] },
  { tab: 'rate limit', story: 'the assistant is slow, and its cost went up. calls bounce back.', cause: 'model', path: ['web', 'checkout', 'assistant', 'model'], sure: 'medium', ill: 'bounce',
    now: { web: [6100, 4], checkout: [6000, 4], assistant: [5900, 12], model: [640, 57] },
    title: 'the model provider is refusing calls, and our retries make it worse.',
    why: ['57% of calls come back as 429, too many requests.', 'the assistant tries each one up to four times without waiting.', 'calls that get through are as fast as ever.'],
    out: ['the network: other calls out are fine.', 'not certain: whether another team shares this key.'] },
  { tab: 'busy, but fine', story: 'traffic is four times higher than usual. only the pulse changes.', cause: '', path: [], sure: '', ill: 'busy',
    now: { web: [201, .1], checkout: [178, .1], stock: [26, 0], postgres: [14, 0] },
    title: 'nothing is broken.',
    why: ['four times the traffic, and every service is as fast as before.', 'errors are unchanged at 0.1%.'],
    out: ['so nobody is woken up.'] },
]
const ms = (v) => v >= 1000 ? (v / 1000).toFixed(1) + ' s' : v + ' ms'
{
  const map = $('map'), o = organ(map), warm = {}
  let fault = FAULTS[0], picked = ''
  const labels = {}
  for (const name in NODES) {
    labels[name] = el('button', { type: 'button', onclick: () => { picked = name; tell(); wake() } })
    map.append(labels[name])
  }
  const scale = () => clamp(map.clientWidth / 760, .5, 1)
  const value = (name) => fault.now[name] || NORMAL[name]
  function tell() {
    for (const name in labels) {
      const [p95, err] = value(name), b = labels[name]
      b.className = name === fault.cause ? 'cause' : ''
      b.setAttribute('aria-pressed', name === picked)
      b.replaceChildren(name, el('small', {}, err >= 1 ? err + '% errors' : ms(p95)))
      b.style.left = NODES[name][0] * 100 + '%'
      b.style.top = `calc(${NODES[name][1] * 100}% + ${NODES[name][2] * scale() + (name === fault.cause ? 17 : 8)}px)`
    }
    const [a, b] = NORMAL[picked], [c, d] = value(picked)
    $('facts').replaceChildren(el('span', { className: picked === fault.cause ? 'hot' : '' }, picked), `: 95% of calls under ${ms(c)}, normally ${ms(a)}. errors ${d}%, normally ${b}%.`)
  }
  /** Eases towards a target, so changing the fault feels like a change of health. */
  const ease = (key, to) => (warm[key] = key in warm && !calm.matches ? warm[key] + (to - warm[key]) * .1 : to)
  const wake = animate(map, (t) => {
    o.fit()
    const k = scale(), g = o.g, ill = fault.ill, u = calm.matches ? .5 : t / (ill === 'busy' ? .52 : fault.cause ? .95 : 1.2) % 1
    const at = (n) => [NODES[n][0] * o.w, NODES[n][1] * o.h]
    const names = Object.keys(NODES), bulbs = names.map((n) => {
      const cause = n === fault.cause, r = NODES[n][2] * k * (1 + (n === 'web' ? .05 : .03) * thump(u))
      return [...at(n), r + ease('r' + n, cause ? 5 * k : 0), ease('h' + n, cause || fault.path.includes(n) ? 1 : 0), ease('c' + n, cause && ill === 'clot' ? 1 : 0)]
    })
    const vessels = CALLS.map(([from, to]) => {
      const hurt = fault.path.includes(from) && fault.path.includes(to), id = from + to, swell = hurt && ill === 'clot' && to === fault.cause
      return { from, to, hurt, pts: o.path(at(from), at(to), [.5, 0, 0]), heat: ease('v' + id, hurt ? 1 : 0),
        r: [(from === 'web' ? 13 : 7.5) * k, ease('e' + id, swell ? 11 : 5.5) * k], soft: (from === 'web' ? 26 : 13) * k + 2 }
    })
    o.draw(bulbs, vessels, u)
    vessels.forEach((v, line) => {
      const last = v.hurt && v.to === fault.cause, clot = last && ill === 'clot', back = last && ill === 'bounce', n = Math.round((ill === 'busy' ? 26 : clot ? 30 : v.hurt ? 14 : 7) * Math.max(k, .7))
      for (let i = 0; i < n; i++) {
        let p = (i / n + chance(i, line) * .05 + t * (ill === 'busy' ? .34 : clot ? .05 : .17)) % 1
        if (clot) p = .93 * (1 - Math.pow(1 - p, 2.6))                      // slower and closer together towards the clot
        if (back && chance(i, 5) < .57) p = .9 * (1 - Math.abs(p * 2 - 1))   // refused: goes back the way it came
        const [x, y, dx, dy] = o.along(v.pts, p), wide = (v.r[0] + (v.r[1] - v.r[0]) * p) * 1.15, side = (chance(i, line + 7) - .5) * wide
        o.cell(x - dy * side, y + dx * side, (2 + 1.1 * chance(i, 3)) * Math.max(k, .75), t * (.6 + chance(i, 2)) + i, v.hurt || ill === 'busy', .95)
      }
    })
    bulbs.forEach(([x, y, r], b) => { // cells turning over inside
      for (let i = 0; i < (b ? 4 : 20); i++) { const a = i * 2.4 + t * .25, d = r * .74 * Math.sqrt(chance(i, b)); if (names[b] !== fault.cause || ill !== 'clot') o.cell(x + Math.cos(a) * d, y + Math.sin(a) * d, 2.3 * Math.max(k, .75), t + i, bulbs[b][3] > .5, .7) }
    })
    if (fault.cause) {
      const [x, y, r] = bulbs[names.indexOf(fault.cause)], R = r + 9 * k
      if (ill === 'burst') for (let i = 0; i < 34; i++) { const p = calm.matches ? chance(i, 4) : (chance(i, 4) + t * (.4 + .3 * chance(i, 8))) % 1, a = -2.95 + 2.75 * chance(i, 6), d = r * .7 + (1 - (1 - p) * (1 - p)) * (34 + 40 * chance(i, 9)) * k; o.cell(x + Math.cos(a) * d, y + Math.sin(a) * d + p * p * 34 * k, (4.2 - 2 * p) * Math.max(k, .75), t * 4 + i, true, Math.min(1, 2.2 * (1 - p))) }
      g.strokeStyle = '#ff4258'; g.lineWidth = 1.5; g.beginPath(); g.arc(x, y, R, 0, 7)
      for (const [cx, cy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { g.moveTo(x + cx * (R - 5), y + cy * (R - 5)); g.lineTo(x + cx * (R + 5), y + cy * (R + 5)) }
      g.stroke()
    }
  })
  tabs($('faults'), FAULTS.map((f) => f.tab), (i) => {
    fault = FAULTS[i]; picked = fault.cause || 'checkout'
    $('story').textContent = fault.story
    const list = (items) => el('ul', { style: 'padding:0' }, ...items.map((x) => el('li', {}, x)))
    $('verdict').replaceChildren(
      el('div', {}, el('span', { className: fault.cause ? 'stamp' : 'stamp calm' }, fault.cause || 'no incident'), el('h3', {}, fault.title), list(fault.why)),
      el('div', { className: 'out' }, el('h4', {}, 'ruled out'), list(fault.out), ...(fault.sure ? [el('h4', { style: 'margin-top:18px' }, 'confidence: ', el('span', { style: 'color:var(--white)' }, fault.sure))] : [])))
    tell(); wake()
  })
  addEventListener('resize', () => { tell(); wake() })
}

// ---------- stippled bars ----------
{
  const c = el('canvas', { width: 64, height: 16 }), g = c.getContext('2d')
  g.fillStyle = '#7a1122'
  for (let y = 0; y < 16; y++) for (let x = 0; x < 64; x++) if ((.5 + .5 * Math.sin(x * Math.PI / 32 + Math.sin(y * Math.PI / 8))) * 6 > BAYER[(y & 3) * 4 + (x & 3)] + .5) g.fillRect(x, y, 1, 1)
  document.documentElement.style.setProperty('--stipple', `url(${c.toDataURL()})`)
}

// ---------- one request ----------
{
  const total = 2310
  const SPANS = [
    [0, 'web', 'GET /checkout', 0, 2310, false, 'status 200. a customer in Lyon.'],
    [1, 'checkout', 'POST /orders', 12, 2302, false, '42 ms of its own work. the rest is waiting.'],
    [2, 'stock', 'GET /stock/a1', 30, 1960, false, 'called once. 24 ms on a normal day.'],
    [3, 'postgres', 'SELECT stock', 42, 1948, true, 'SELECT left FROM stock WHERE sku = ?  one row came back.', '14:07:31.948  warn  stock  slow query: 1906 ms'],
    [2, 'payments', 'POST /charge', 1972, 2290, false, 'version 2.3.0. approved.'],
    [3, 'postgres', 'INSERT charges', 1984, 2233, true, 'INSERT INTO charges VALUES (?, ?, ?)  one row written.'],
  ]
  const box = $('waterfall')
  SPANS.forEach(([deep, service, name, from, to, bad, about, log], i) => {
    const bar = el('i', { className: bad ? 'bad' : '' }); bar.style.left = from / total * 100 + '%'; bar.style.width = (to - from) / total * 100 + '%'
    const more = el('div', { className: 'detail', hidden: i !== 3 }, `${name}: started at ${from} ms, took ${to - from} ms. ${about}`)
    const row = el('button', { type: 'button', className: 'row', onclick: () => { more.hidden = !more.hidden; row.setAttribute('aria-expanded', !more.hidden) } },
      el('span', { style: `padding-left:${deep * 16}px` }, el('span', { className: bad ? 'hot' : '' }, service), ' ', el('span', { className: 'gray' }, name)), el('span', { className: 'track' }, bar), el('span', { className: 'right soft' }, ms(to - from)))
    row.setAttribute('aria-expanded', !more.hidden)
    box.append(row, more)
    if (log) box.append(el('p', { className: 'log', style: `padding-left:${deep * 16 + 16}px` }, el('span', { className: 'hot' }, '▸ '), log))
  })
}

// ---------- AI calls ----------
{
  const table = (head, rows, from) => el('div', { className: 'wide' }, el('table', {}, el('thead', {}, el('tr', {}, ...head.map((h, i) => el('th', { className: i >= from ? 'right' : '' }, h)))),
    el('tbody', {}, ...rows.map((r) => el('tr', {}, ...r.map((c, i) => el('td', { className: i >= from ? 'right' : '' }, c)))))))
  const red = (t) => el('span', { className: 'hot' }, t), stamp = (t) => el('span', { className: 'stamp' }, t)
  const views = [
    () => [el('p', { className: 'say' }, 'one day, by feature. a missing price is never shown as zero.'),
      table(['feature', 'team', 'model', 'calls', 'failed', 'cost'], [
        ['assistant', 'shop', 'large', '1,284', red('12%'), '$41.20'], ['search', 'catalog', 'small', '20,310', '0.1%', '$3.10'],
        ['summaries', 'support', 'new', '96', '0%', red('unknown')], ['total', '', '', '21,690', '', '$44.30 + unknown']], 3)],
    () => [el('p', { className: 'say' }, 'one question to an agent, start to finish. it asked the same thing five times.'),
      table(['step', 'what', 'tokens', 'time', 'cost'], [
        ['1', 'model: decide what to do', '1,820', '1.1 s', '$0.021'], ['2', 'tool: find_order("A-1043")', '', '40 ms', ''],
        ['3–10', el('span', {}, 'the same two steps, four more times ', stamp('loop')), '8,960', '5.2 s', '$0.104'],
        ['11', 'model: "I could not find that order."', '2,410', '1.4 s', '$0.029'], ['', 'the whole run', '13,190', '7.7 s', '$0.154']], 2)],
  ]
  tabs($('aitabs'), ['cost', 'an agent run'], (i) => $('aibody').replaceChildren(...views[i]()))
}

// ---------- evidence ----------
{
  const b = (t) => el('b', {}, t), i = (t) => el('i', {}, t)
  const views = [
    () => [el('p', { className: 'say' }, 'what the incident says.'),
      el('pre', {}, 'postgres went from ', b('12 ms'), ' to ', b('1,900 ms'), ' at 14:02.\n\n', i('based on 48,211 spans between 13:30 and 14:10')) ],
    () => [el('p', { className: 'say' }, 'the same claim as SQL. run it in DuckDB, without us.'),
      el('pre', {}, b('SELECT'), " date_trunc('minute', start_at) ", b('AS'), ' minute,\n       quantile_cont(duration_ns, 0.95) / 1e6 ', b('AS'), ' p95_ms\n', b('FROM'), " iceberg_scan('s3://your-bucket/spans')\n",
        b('WHERE'), " service = 'postgres'\n  ", b('AND'), " start_at ", b('BETWEEN'), " '2026-12-25 13:30' ", b('AND'), " '2026-12-25 14:10'\n", b('GROUP BY'), ' minute ', b('ORDER BY'), ' minute;') ],
  ]
  tabs($('sqltabs'), ['the claim', 'the query'], (k) => $('sqlbody').replaceChildren(...views[k]()))
}
