let scouts        = global.get("scouts","file");
let scout         = flow.get("scout")
let announce      = flow.get("announcement")
let announcenode  = flow.get("announce_node")

/* topic post precedence order:

    1. Broadcast
    2. All selected MAC address
    3. Group Node

*/
//node.warn({"announce ":announce})
let newmsg = {}
newmsg.payload=msg.payload
if (msg.topic=="node"){
    newmsg.topic = "scout/$group/" + msg.node + "/$action";
    return newmsg;     
}
else if (msg.topic == "scout") {
    for (let i = 0; i < scouts.length; i++) {
        if (scouts[i].isChecked) {
            newmsg.topic = "scout/" + scouts[i].mac + "/$action";
            node.send(newmsg)
        }
    }
}
else
    switch(announce){
        case 0:
            newmsg.topic = "scout/$group/" + announcenode+"/$action";
            return newmsg;     
        case 1:
            newmsg.topic = "scout/$broadcast/$action"

            const timestamp = Date.now();
            // Store the timestamp in global context
            //const sentTimestamps = global.get('sentTimestamps') || {};
            global.set('sentTimestamp', timestamp);               

            return newmsg;    
        case 2:
            for (let i=0;i<scouts.length;i++){
                if (scouts[i].isChecked){
                    newmsg.topic="scout/"+scouts[i].mac+"/$action";
                    node.send(newmsg)
                }
            }
            break;
    }
