// --- OPTIONS ---

// When true, each incoming full path also creates parent path entries.
// Example:
// symphony/devices/scouts
// becomes:
// 1 | symphony
// 2 | symphony/devices
// 3 | symphony/devices/scouts
const CREATE_SUBPATH_NODES = true;

// Preserve old join ordering where possible, then compact to 1..N.
const PRESERVE_JOIN_ORDER = true;


// --- INPUTS ---

const incomingNodesRaw = Array.isArray(msg.payload) ? msg.payload : [];
const existingNodes = global.get("nodes", "file") || [];


// --- HELPERS ---

function isValidJoin(value) {
    const n = Number(value);
    return Number.isInteger(n) && n > 0;
}

function getPath(item) {
    if (!item || typeof item !== "object") return "";
    return String(item.path || item.node || "").trim().replace(/^\/+|\/+$/g, "");
}

function expandPathParts(path) {
    const parts = String(path || "")
        .split("/")
        .map(part => part.trim())
        .filter(Boolean);

    return parts.map((_, index) => {
        return parts.slice(0, index + 1).join("/");
    });
}


// --- BUILD EXISTING LOOKUP BY PATH ONLY ---

const existingByPath = new Map();

existingNodes.forEach(item => {
    const path = getPath(item);
    if (!path) return;

    if (!existingByPath.has(path)) {
        existingByPath.set(path, item);
    }
});


// --- EXPAND / NORMALIZE INCOMING NODES ---

const expandedIncoming = [];

incomingNodesRaw.forEach((item, arrayIndex) => {
    const fullPath = getPath(item);

    if (!fullPath) {
        node.warn(`Skipping node with no path/node field at incoming index ${arrayIndex}`);
        return;
    }

    const paths = CREATE_SUBPATH_NODES
        ? expandPathParts(fullPath)
        : [fullPath];

    paths.forEach((path, depthIndex) => {
        const isLeaf = path === fullPath;

        expandedIncoming.push({
            ...item,

            // The unique logical identity
            path,
            node: path,

            // Metadata
            fullPath,
            isSubpath: !isLeaf,
            depth: depthIndex + 1,
            _incomingIndex: arrayIndex,
            _depthIndex: depthIndex,

            raw: {
                ...(item.raw || {}),
                path,
                fullPath,
                isSubpath: !isLeaf,
                depth: depthIndex + 1
            }
        });
    });
});


// --- DE-DUPE INCOMING NODES BY PATH ---
// If a path appears more than once, prefer the real/leaf node over a synthetic parent.
// Otherwise keep the first occurrence for stable ordering.

const incomingByPath = new Map();

expandedIncoming.forEach(item => {
    const path = getPath(item);
    if (!path) return;

    const existing = incomingByPath.get(path);

    if (!existing) {
        incomingByPath.set(path, item);
        return;
    }

    // Prefer a real leaf node over a generated parent/subpath node.
    if (existing.isSubpath && !item.isSubpath) {
        incomingByPath.set(path, item);
    }
});

const uniqueIncoming = Array.from(incomingByPath.values());


// --- MERGE CURRENT NODE DATA WITH SAVED SETTINGS ---

let merged = uniqueIncoming.map(item => {
    const existing = existingByPath.get(item.path);

    const mergedNode = {
        ...item
    };

    if (PRESERVE_JOIN_ORDER && existing && isValidJoin(existing.join)) {
        mergedNode._desiredJoin = Number(existing.join);
    } else if (PRESERVE_JOIN_ORDER && isValidJoin(item.join)) {
        mergedNode._desiredJoin = Number(item.join);
    } else {
        mergedNode._desiredJoin = Number.MAX_SAFE_INTEGER;
    }

    // Preserve existing preset by path
    if (existing && existing.preset !== undefined) {
        mergedNode.preset = existing.preset;
    } else if (item.preset !== undefined) {
        mergedNode.preset = item.preset;
    } else {
        mergedNode.preset = "";
    }

    return mergedNode;
});


// --- SORT BY PREVIOUS JOIN ORDER, THEN PATH HIERARCHY ---
// This keeps existing joins mostly stable, while new subpaths sort naturally.

merged.sort((a, b) => {
    if (a._desiredJoin !== b._desiredJoin) {
        return a._desiredJoin - b._desiredJoin;
    }

    if (a._incomingIndex !== b._incomingIndex) {
        return a._incomingIndex - b._incomingIndex;
    }

    if (a._depthIndex !== b._depthIndex) {
        return a._depthIndex - b._depthIndex;
    }

    return String(a.path).localeCompare(String(b.path));
});


// --- REASSIGN JOINS AS CLEAN 1..N SERIES ---
// Guarantees:
// - no duplicate joins
// - no gaps
// - one join per unique path

const nodes = merged.map((item, index) => {
    const cleanNode = {
        ...item,
        join: index + 1
    };

    delete cleanNode._desiredJoin;
    delete cleanNode._incomingIndex;
    delete cleanNode._depthIndex;

    return cleanNode;
});


// --- SAVE / RETURN ---

global.set("nodes", nodes, "file");

msg.payload = nodes;
return msg;