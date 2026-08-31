// --- ISC ENCODER ---

const offsetRaw = env.get("ISCoffset");
const offset = Number.isFinite(Number(offsetRaw)) ? Number(offsetRaw) : 0;

if (!Number.isFinite(Number(offsetRaw))) {
    node.warn(`Invalid ISCoffset "${offsetRaw}", using 0`);
}

// --- HELPERS ---

function toInt(v, label) {
    if (typeof v === "boolean") return v ? 1 : 0;

    const n = Number.parseInt(v, 10);

    if (!Number.isFinite(n)) {
        node.warn(`Invalid ${label}: ${v}`);
        return null;
    }

    return n;
}

function getAt(v, isArray, i) {
    return isArray ? v[i] : v;
}

// --- ISC FRAME BUILDERS ---

function fnISCdigital(chan, val) {
    chan = toInt(chan, "digital channel");
    val = toInt(val, "digital value");

    if (chan === null || val === null) return null;

    if (val !== 0 && val !== 1) {
        node.warn(`Digital value must be 0 or 1 (or boolean): ${val}`);
        return null;
    }

    // Channels are 1-indexed; wire field is 12 bits, so user max = 4096 - offset.
    const maxChan = 0x1000 - offset;

    if (chan < 1 || chan > maxChan) {
        node.warn(`Digital channel out of range (1..${maxChan} with offset=${offset}): ${chan}`);
        return null;
    }

    chan = chan + offset - 1;

    const idx = ((chan << 1) & 0x1F00) | (chan & 0x7F);
    const an = (((val & 0x01) ^ 0x01) << 13);
    const x = (0x8000 | idx | an) & 0xFFFF;

    const buf = Buffer.allocUnsafe(2);
    buf[0] = (x >> 8) & 0xFF;
    buf[1] = x & 0xFF;

    return buf;
}

function fnISCanalog(chan, val) {
    chan = toInt(chan, "analog channel");
    val = toInt(val, "analog value");

    if (chan === null || val === null) return null;

    // Channel field is 10 bits → user max = 1024 (after the chan-1 offset).
    if (chan < 1 || chan > 0x400) {
        node.warn(`Analog channel out of range (1..1024): ${chan}`);
        return null;
    }

    // Value field is 16 bits unsigned.
    if (val < 0 || val > 0xFFFF) {
        node.warn(`Analog value out of range (0..65535): ${val}`);
        return null;
    }

    chan = chan - 1;

    const idx = ((((chan << 1) & 0x0700) | (chan & 0x7F)) << 16) >>> 0;
    const an = (((val & 0xC000) << 14) | ((val & 0x3F80) << 1) | (val & 0x7F)) >>> 0;
    const x = (0xC0000000 | idx | an) >>> 0;

    const buf = Buffer.allocUnsafe(4);
    buf[0] = (x >>> 24) & 0xFF;
    buf[1] = (x >>> 16) & 0xFF;
    buf[2] = (x >>> 8) & 0xFF;
    buf[3] = x & 0xFF;

    return buf;
}

function fnISCserial(chan, val) {
    chan = toInt(chan, "serial channel");

    if (chan === null) return null;

    // Channel field is 10 bits → user max = 1024 (after the chan-1 offset).
    if (chan < 1 || chan > 0x400) {
        node.warn(`Serial channel out of range (1..1024): ${chan}`);
        return null;
    }

    if (val === undefined || val === null) {
        node.warn("Invalid serial payload");
        return null;
    }

    const data = Buffer.isBuffer(val)
        ? val
        : Buffer.from(String(val), "latin1");

    if (data.length === 0) {
        node.warn("Serial payload is empty; decoder drops zero-length frames");
        return null;
    }

    // 0xFF is the frame terminator; any 0xFF in the payload truncates the frame on decode.
    if (data.indexOf(0xFF) !== -1) {
        node.warn("Serial payload contains 0xFF; this would terminate the frame early");
        return null;
    }

    chan = chan - 1;

    const idx = ((chan << 1) & 0x0700) | (chan & 0x7F);
    const x = (0xC800 | idx) & 0xFFFF;

    const buf = Buffer.allocUnsafe(2 + data.length + 1);

    buf[0] = (x >> 8) & 0xFF;
    buf[1] = x & 0xFF;

    data.copy(buf, 2);

    buf[buf.length - 1] = 0xFF;

    return buf;
}

function ISC(topic, channel, payload) {
    switch (String(topic).toLowerCase()) {
        case "digital":
            return fnISCdigital(channel, payload);

        case "analog":
            return fnISCanalog(channel, payload);

        case "serial":
            return fnISCserial(channel, payload);

        default:
            node.warn(`Unsupported ISC topic: ${topic}`);
            return null;
    }
}

// --- PAYLOAD / CHANNEL ARRAY HANDLING ---

const payloadIsArray = Array.isArray(msg.payload);
const channelIsArray = Array.isArray(msg.channel);

const payloadLen = payloadIsArray ? msg.payload.length : 1;
const channelLen = channelIsArray ? msg.channel.length : 1;

if (payloadLen === 0) {
    node.warn("msg.payload is an empty array");
    return null;
}

if (channelLen === 0) {
    node.warn("msg.channel is an empty array");
    return null;
}

let count;

if (payloadIsArray && channelIsArray) {
    count = Math.min(payloadLen, channelLen);

    if (payloadLen !== channelLen) {
        node.warn(`payload/channel length mismatch: payload=${payloadLen}, channel=${channelLen}; using ${count}`);
    }
} else {
    count = payloadIsArray ? payloadLen : channelIsArray ? channelLen : 1;
}

// --- BUILD FINAL BUFFER ---

const chunks = [];

for (let i = 0; i < count; i++) {
    const payload = getAt(msg.payload, payloadIsArray, i);
    const channel = getAt(msg.channel, channelIsArray, i);

    const buf = ISC(msg.topic, channel, payload);

    if (buf) {
        chunks.push(buf);
    }
}

if (!chunks.length) {
    node.warn("No ISC frames generated");
    return null;
}

msg.payload = chunks.length === 1 ? chunks[0] : Buffer.concat(chunks);

return msg;