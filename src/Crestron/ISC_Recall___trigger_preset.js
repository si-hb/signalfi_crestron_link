const presets = global.get("presets", "file") || [];
const nodes = global.get("nodes", "file") || [];

const channel = Number(msg.channel);

// --- BASIC VALIDATION ---

if (!Number.isInteger(channel)) {
    node.warn(`Invalid msg.channel: ${msg.channel}`);
    return null;
}

if (!Array.isArray(nodes)) {
    node.warn("global nodes is not an array");
    return null;
}

if (!Array.isArray(presets)) {
    node.warn("global presets is not an array");
    return null;
}


// --- PRESET ASSIGNMENT HANDLER ---

if (msg.topic === "analog") {
    const idx = nodes.findIndex(n => Number(n.join) === channel);
    const presetIdx = Number(msg.payload);

    if (idx < 0) {
        node.warn(`No node found for join/channel ${channel}`);
        return null;
    }

    if (!Number.isInteger(presetIdx) || !presets[presetIdx]) {
        node.warn(`Invalid preset index: ${msg.payload}`);
        return null;
    }

    nodes[idx].preset = presetIdx;
    global.set("nodes", nodes, "file");

    msg.payload = nodes[idx];
    return [null,null,{payload:null}];
}


// --- DIGITAL HIGH HANDLER ---

if (msg.topic === "digital" && msg.payload) {

    if (!nodes.length || !presets.length) {
        node.warn("Missing nodes or presets");
        return null;
    }


    // --- TRIGGER PRESET: CHANNELS 1-20 ---

    if (channel >= 1 && channel < 21) {
        const idx = nodes.findIndex(n => Number(n.join) === channel);

        if (idx < 0) {
            node.warn(`No node found for join/channel ${channel}`);
            return null;
        }

        const presetIdx = Number(nodes[idx].preset);
        const preset = presets[presetIdx];

        if (!Number.isInteger(presetIdx) || !preset) {
            node.warn(`No valid preset assigned to node ${nodes[idx].path}`);
            return null;
        }

        const playmsg = {
            topic: "node",
            node: nodes[idx].path,
            path: nodes[idx].path,
            payload: {
                act: "ply",
                aud: preset.aud,
                rpt: preset.rpt,
                col: preset.clr,
                pat: preset.pat,
                dur: preset.dur,
                brt: preset.brt,
                //vol: preset.vol
            }
        };

        return [null, playmsg, {payload:null}];
    }


    // --- NODE CANCEL: CHANNELS 21-40 ---

    if (channel >= 21 && channel < 41) {
        const join = channel - 20;
        const idx = nodes.findIndex(n => Number(n.join) === join);

        if (idx < 0) {
            node.warn(`No node found for cancel join/channel ${join}`);
            return null;
        }

        const playmsg = {
            topic: "node",
            node: nodes[idx].path,
            path: nodes[idx].path,
            payload: {
                act: "stp"
            }
        };

        return [null, playmsg];
    }


    // --- REFRESH ISC SIGNALS TO CRESTRON ---

    if (channel === 41) {
        const refreshmsg = {
            topic: "isc",
            payload: {
                isc: "refresh"
            }
        };

        return [refreshmsg];
    }

    node.warn(`Unhandled digital channel: ${channel}`);
    return null;
}

return null;