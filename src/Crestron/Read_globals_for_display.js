/*
    Read current globals and shape them for the dashboard.

    Expected globals:
    - global.get("nodes", "file")
    - global.get("presets", "file")

    Output payload:
    {
        updatedAt,
        nodes: [
            {
                join,
                path,
                node,
                preset,
                presetName,
                raw
            }
        ],
        presets: [
            {
                number,
                name,
                data
            }
        ]
    }
*/

const nodesRaw = global.get("nodes", "file") || [];
const presetsRaw = global.get("presets", "file") || [];

const nodes = Array.isArray(nodesRaw) ? nodesRaw : [];
const presets = Array.isArray(presetsRaw) ? presetsRaw : [];

const presetRows = presets.map((p, i) => {
    const preset = p || {};
    return {
        number: i,
        name: preset.name || `Preset ${i}`,
        data: preset
    };
});

const nodeRows = nodes
    .map((n, i) => {
        const nodeObj = n || {};
        const join = Number.isFinite(Number(nodeObj.join)) ? Number(nodeObj.join) : i + 1;
        const presetIdx = Number(nodeObj.preset);
        const hasPreset = Number.isInteger(presetIdx) && presetIdx >= 0 && presetIdx < presets.length;

        return {
            join,
            path: nodeObj.path || "",
            node: nodeObj.path || nodeObj.node || "",
            preset: hasPreset ? presetIdx : "",
            presetName: hasPreset ? (presets[presetIdx].name || `Preset ${presetIdx}`) : "",
            raw: nodeObj
        };
    })
    .sort((a, b) => a.join - b.join);

msg.topic = "nodes-presets-view";
msg.payload = {
    updatedAt: new Date().toLocaleString(),
    nodes: nodeRows,
    presets: presetRows
};

return msg;