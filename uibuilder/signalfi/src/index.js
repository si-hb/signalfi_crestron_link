/** SignalFi - Nodes & Presets monitor (uibuilder front-end)
 *
 * Mirrors the "Nodes and presets table" ui_template, and adds the ability to
 * re-order nodes by bumping them up/down the list.
 *
 * Node-RED -> browser
 *   msg.topic   = "nodes-presets-view"
 *   msg.payload = { updatedAt, nodes:[{join,path,node,preset,presetName,raw}], presets:[{number,name,data}] }
 *
 * browser -> Node-RED
 *   { topic: "nodes-refresh" }
 *   { topic: "nodes-reorder", payload: { action: "up"|"down"|"top"|"bottom", join: <current join> } }
 *
 * The join numbers are re-issued as a clean 1..N series by the flow, so the
 * browser only ever sends the join a row currently has - never a new one.
 */

'use strict'

// --- STATE ---

const state = {
    updatedAt: '',
    nodes: [],
    presets: [],
    selectedPreset: null,  // preset number, or null
    pending: false,        // a reorder is in flight
    movedPath: null,       // path of the last node moved, for the flash highlight
}

let pendingTimer = null

// --- ELEMENTS ---

const el = {
    conn: document.getElementById('np-conn'),
    updated: document.getElementById('np-updated'),
    refresh: document.getElementById('np-refresh'),
    pending: document.getElementById('np-pending'),
    nodesBody: document.getElementById('np-nodes-body'),
    presetsBody: document.getElementById('np-presets-body'),
    detailTitle: document.getElementById('np-detail-title'),
    detailBody: document.getElementById('np-detail-body'),
}

// --- HELPERS ---

function formatValue(value) {
    if (value === null || value === undefined) return ''
    if (typeof value === 'object') return JSON.stringify(value, null, 2)
    return String(value)
}

function emptyRow(cols, text) {
    const tr = document.createElement('tr')
    const td = document.createElement('td')
    td.colSpan = cols
    td.className = 'np-detail-empty'
    td.textContent = text
    tr.appendChild(td)
    return tr
}

function cell(row, text, className) {
    const td = document.createElement('td')
    if (className) td.className = className
    if (text !== undefined) td.textContent = text
    row.appendChild(td)
    return td
}

function orderButton(label, title, action, join, disabled) {
    const btn = document.createElement('button')
    btn.type = 'button'
    btn.className = 'np-btn'
    btn.textContent = label
    btn.title = title
    btn.disabled = !!disabled || state.pending
    btn.addEventListener('click', () => reorder(action, join))
    return btn
}

// --- RENDER ---

function renderNodes() {
    const body = el.nodesBody
    body.textContent = ''

    if (!state.nodes.length) {
        body.appendChild(emptyRow(4, 'No nodes found in global context.'))
        return
    }

    const last = state.nodes.length - 1

    state.nodes.forEach((n, i) => {
        const tr = document.createElement('tr')
        tr.className = 'np-node-row'
        if (state.movedPath && n.path === state.movedPath) tr.classList.add('moved')

        cell(tr, String(n.join), 'np-join')
        cell(tr, n.node || n.path, 'np-node')

        const presetCell = cell(tr, undefined, '')
        if (n.preset === '' || n.preset === undefined || n.preset === null) {
            const span = document.createElement('span')
            span.className = 'np-preset-empty'
            span.textContent = 'unassigned'
            presetCell.appendChild(span)
        } else {
            presetCell.textContent = `${n.preset} — ${n.presetName}`
        }

        const orderCell = cell(tr, undefined, 'np-order')
        orderCell.appendChild(orderButton('⤒', 'Move to top', 'top', n.join, i === 0))
        orderCell.appendChild(orderButton('▲', 'Move up', 'up', n.join, i === 0))
        orderCell.appendChild(orderButton('▼', 'Move down', 'down', n.join, i === last))
        orderCell.appendChild(orderButton('⤓', 'Move to bottom', 'bottom', n.join, i === last))

        body.appendChild(tr)
    })
}

function renderPresets() {
    const body = el.presetsBody
    body.textContent = ''

    if (!state.presets.length) {
        body.appendChild(emptyRow(2, 'No presets found in global context.'))
        return
    }

    state.presets.forEach(p => {
        const tr = document.createElement('tr')
        tr.className = 'np-preset-row'
        if (state.selectedPreset === p.number) tr.classList.add('active')
        tr.addEventListener('click', () => selectPreset(p.number))

        cell(tr, String(p.number), 'np-number')
        cell(tr, p.name)

        body.appendChild(tr)
    })
}

function renderDetail() {
    const preset = state.presets.find(p => p.number === state.selectedPreset)

    el.detailTitle.textContent = preset ? ` — ${preset.number}: ${preset.name}` : ''
    el.detailBody.textContent = ''

    if (!preset) {
        const div = document.createElement('div')
        div.className = 'np-detail-empty'
        div.textContent = 'Click a preset to inspect its full contents.'
        el.detailBody.appendChild(div)
        return
    }

    const table = document.createElement('table')
    table.className = 'np-kv'
    const tbody = document.createElement('tbody')

    Object.keys(preset.data || {}).forEach(key => {
        const tr = document.createElement('tr')
        cell(tr, key, 'np-kv-key')
        const td = cell(tr, undefined, '')
        const pre = document.createElement('pre')
        pre.className = 'np-code'
        pre.textContent = formatValue(preset.data[key])
        td.appendChild(pre)
        tbody.appendChild(tr)
    })

    table.appendChild(tbody)
    el.detailBody.appendChild(table)
}

function render() {
    el.updated.textContent = state.updatedAt ? `Updated: ${state.updatedAt}` : ''
    el.pending.hidden = !state.pending
    el.refresh.disabled = state.pending
    renderNodes()
    renderPresets()
    renderDetail()
}

// --- ACTIONS ---

function selectPreset(number) {
    state.selectedPreset = state.selectedPreset === number ? null : number
    renderPresets()
    renderDetail()
}

function setPending(on) {
    state.pending = on
    clearTimeout(pendingTimer)
    if (on) {
        // Never leave the table locked if the flow does not answer.
        pendingTimer = setTimeout(() => {
            state.pending = false
            render()
        }, 4000)
    }
}

function reorder(action, join) {
    if (state.pending) return

    const moving = state.nodes.find(n => n.join === join)
    state.movedPath = moving ? moving.path : null

    setPending(true)
    render()

    uibuilder.send({
        topic: 'nodes-reorder',
        payload: { action: action, join: join },
    })
}

function requestRefresh() {
    uibuilder.send({ topic: 'nodes-refresh', payload: Date.now() })
}

el.refresh.addEventListener('click', requestRefresh)

// --- UIBUILDER WIRING ---

uibuilder.onChange('msg', msg => {
    if (!msg || msg.topic !== 'nodes-presets-view') return

    const payload = msg.payload || {}

    state.updatedAt = payload.updatedAt || ''
    state.nodes = Array.isArray(payload.nodes) ? payload.nodes : []
    state.presets = Array.isArray(payload.presets) ? payload.presets : []

    // Drop the selection if that preset no longer exists.
    if (state.selectedPreset !== null && !state.presets.some(p => p.number === state.selectedPreset)) {
        state.selectedPreset = null
    }

    setPending(false)
    render()

    // Clear the "just moved" highlight once it has played.
    if (state.movedPath) {
        const path = state.movedPath
        setTimeout(() => {
            if (state.movedPath === path) {
                state.movedPath = null
                renderNodes()
            }
        }, 1300)
    }
})

function showConnection(connected) {
    el.conn.textContent = connected ? 'online' : 'offline'
    el.conn.className = connected ? 'np-pill np-pill-on' : 'np-pill np-pill-off'
}

uibuilder.onChange('ioConnected', connected => {
    showConnection(connected)
    if (connected) requestRefresh()
})

// onChange only fires on a *change*, so cover the case where the socket was
// already up by the time this script registered its handler.
if (uibuilder.get('ioConnected')) {
    showConnection(true)
    requestRefresh()
}
