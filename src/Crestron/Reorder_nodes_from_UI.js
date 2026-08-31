/*
    Handles commands sent from the uibuilder "signalfi" front-end.

    Incoming msg.topic:
    - "nodes-refresh"  -> just ask for the current view to be re-sent
    - "nodes-reorder"  -> payload { action: "up"|"down"|"top"|"bottom", join: <current join> }

    Array order and the join series are kept in lock-step: "ISC online, update
    client" derives the Crestron serial joins from the array index, while
    "ISC Recall & trigger preset" looks nodes up by join. Moving a row therefore
    has to move the array entry AND re-issue joins as a clean 1..N series, the
    same way "Nodes from signalfi-web" does.

    Outputs:
    1 - trigger for "Read globals for display" (re-sends the view to the UI)
    2 - trigger for "ISC online, update client" (only after a real reorder)
*/

const topic = String(msg.topic || "");

if (topic !== "nodes-reorder" && topic !== "nodes-refresh") {
    return null;
}


// --- PLAIN REFRESH ---

if (topic === "nodes-refresh") {
    return [{ topic: "refresh", payload: Date.now() }, null];
}


// --- REORDER ---

const command = msg.payload || {};
const action = String(command.action || "");
const join = Number(command.join);

const nodesRaw = global.get("nodes", "file");
const nodes = Array.isArray(nodesRaw) ? nodesRaw.slice() : [];

if (!nodes.length) {
    node.warn("Reorder ignored: global nodes is empty or not an array");
    return [{ topic: "refresh", payload: Date.now() }, null];
}

// Work from join order so the array we splice matches what the UI is showing.
nodes.sort((a, b) => {
    const ja = Number(a && a.join);
    const jb = Number(b && b.join);
    return (Number.isFinite(ja) ? ja : Number.MAX_SAFE_INTEGER)
         - (Number.isFinite(jb) ? jb : Number.MAX_SAFE_INTEGER);
});

const fromIndex = nodes.findIndex(n => Number(n && n.join) === join);

if (fromIndex < 0) {
    node.warn(`Reorder ignored: no node with join ${command.join}`);
    return [{ topic: "refresh", payload: Date.now() }, null];
}

const lastIndex = nodes.length - 1;
let toIndex;

switch (action) {
    case "up":
        toIndex = fromIndex - 1;
        break;
    case "down":
        toIndex = fromIndex + 1;
        break;
    case "top":
        toIndex = 0;
        break;
    case "bottom":
        toIndex = lastIndex;
        break;
    default:
        node.warn(`Reorder ignored: unknown action "${action}"`);
        return [{ topic: "refresh", payload: Date.now() }, null];
}

// Already at the end it was asked to move towards - nothing to do.
if (toIndex < 0 || toIndex > lastIndex || toIndex === fromIndex) {
    return [{ topic: "refresh", payload: Date.now() }, null];
}

const [moved] = nodes.splice(fromIndex, 1);
nodes.splice(toIndex, 0, moved);


// --- RE-ISSUE JOINS AS A CLEAN 1..N SERIES ---

const reordered = nodes.map((item, index) => ({
    ...item,
    join: index + 1
}));

global.set("nodes", reordered, "file");

node.status({
    fill: "green",
    shape: "dot",
    text: `${moved.path || moved.node} -> join ${toIndex + 1}`
});

const trigger = {
    topic: "refresh",
    payload: Date.now(),
    reorder: {
        action,
        path: moved.path || moved.node || "",
        fromJoin: fromIndex + 1,
        toJoin: toIndex + 1
    }
};

// Second output refreshes the Crestron serials, which are index-derived.
return [trigger, { payload: null }];
