// --- ISC DECODER ---

const STORE_KEY = "ISCrx";

// Digital uses offset in your original decoder.
// Analog and serial do not.
const offsetRaw = env.get("ISCoffset");
let offset = 0;

if (offsetRaw !== undefined && offsetRaw !== null && offsetRaw !== "") {
    const n = Number(offsetRaw);

    if (Number.isFinite(n)) {
        offset = Math.trunc(n);
    } else {
        node.warn(`Invalid ISCoffset "${offsetRaw}", using 0`);
    }
}

// --- HELPERS ---

function asBuffer(value) {
    if (Buffer.isBuffer(value)) return value;
    if (value instanceof Uint8Array) return Buffer.from(value);
    if (Array.isArray(value)) return Buffer.from(value);
    if (value === undefined || value === null) return Buffer.alloc(0);

    try {
        return Buffer.from(value);
    } catch (err) {
        node.warn(`Unable to convert msg.payload to Buffer: ${err.message}`);
        return null;
    }
}

function isDigitalStart(b) {
    return (b & 0xC0) === 0x80;
}

function isAnalogStart(b) {
    return (b & 0xC8) === 0xC0;
}

function isSerialStart(b) {
    return (b & 0xC8) === 0xC8;
}

function hasHighBit(b) {
    return (b & 0x80) !== 0;
}

// --- COLLECT RX BUFFER ---

const incoming = asBuffer(msg.payload);

if (!incoming) {
    return null;
}

const previous = asBuffer(flow.get(STORE_KEY));

let RX;

if (previous && previous.length && incoming.length) {
    RX = Buffer.concat([previous, incoming]);
} else if (previous && previous.length) {
    RX = previous;
} else {
    RX = incoming;
}

if (!RX.length) {
    return null;
}

// --- DECODE FRAMES ---

let i = 0;
let remainder = null;

while (i < RX.length) {
    const b0 = RX[i];

    // --- DIGITAL: 2 bytes ---
    if (isDigitalStart(b0)) {
        if (RX.length - i < 2) {
            remainder = RX.slice(i);
            break;
        }

        const b1 = RX[i + 1];

        // Second byte should be a 7-bit data byte.
        if (hasHighBit(b1)) {
            i++;
            continue;
        }

        const channel = (((b0 & 0x1F) << 7) | (b1 & 0x7F)) + 1 - offset;
        const value = (((b0 & 0x20) >> 5) ^ 0x01) === 1;

        node.send({
            topic: "digital",
            channel,
            payload: value
        });

        i += 2;
        continue;
    }

    // --- ANALOG: 4 bytes ---
    if (isAnalogStart(b0)) {
        if (RX.length - i < 4) {
            remainder = RX.slice(i);
            break;
        }

        const b1 = RX[i + 1];
        const b2 = RX[i + 2];
        const b3 = RX[i + 3];

        // Remaining analog bytes should be 7-bit data bytes.
        if (hasHighBit(b1) || hasHighBit(b2) || hasHighBit(b3)) {
            i++;
            continue;
        }

        const channel = (((b0 & 0x07) << 7) | (b1 & 0x7F)) + 1;
        const value = (((b0 & 0x30) << 10) | ((b2 & 0x7F) << 7) | (b3 & 0x7F)) | 0;

        node.send({
            topic: "analog",
            channel,
            payload: value
        });

        i += 4;
        continue;
    }

    // --- SERIAL: 2-byte header + data + 0xFF ---
    if (isSerialStart(b0)) {
        if (RX.length - i < 2) {
            remainder = RX.slice(i);
            break;
        }

        const b1 = RX[i + 1];

        // Header byte 2 should be a 7-bit data byte.
        if (hasHighBit(b1)) {
            i++;
            continue;
        }

        const eos = RX.indexOf(0xFF, i + 2);

        if (eos < 0) {
            remainder = RX.slice(i);
            break;
        }

        const data = RX.slice(i + 2, eos);

        if (data.length) {
            const channel = (((b0 & 0x07) << 7) | (b1 & 0x7F)) + 1;

            node.send({
                topic: "serial",
                channel,
                payload: data.toString("latin1")
            });
        }

        i = eos + 1;
        continue;
    }

    // Unknown byte: skip it and keep scanning.
    i++;
}

// --- PRESERVE ONLY INCOMPLETE TRAILING FRAME ---

if (remainder && remainder.length) {
    flow.set(STORE_KEY, remainder);
} else {
    flow.set(STORE_KEY, null);
}

return null;