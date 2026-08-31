let nodes = global.get("nodes","file") || []
let presets = global.get("presets","file") || []
let scouts= global.get("scouts","file") || []
for (let i=0;i<nodes.length;i++){
    let nd={
        "payload": nodes[i].node,
        "channel": i + 21,
        "topic":"serial"
    }
    node.send(nd);
}    

for (let i=0;i<presets.length;i++){
    let nd={
        "payload": presets[i].name,
        "channel": i + 41,
        "topic":"serial"
    }
    node.send(nd);
}    

for (let i=0;i<scouts.length;i++){
    let nd={
        "payload": scouts[i].mac,
        "channel": i + 51,
        "topic":"serial"
    }
    node.send(nd);
    let online=0;
    if (scouts[i].state.status!="offline")
        online=1
    nd={
        "payload": online,
        "channel": i + 1,
        "topic":"digital"
    }
    node.send(nd);
}
