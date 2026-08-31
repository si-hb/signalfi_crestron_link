
// mqtt in node, topic: scout/$server/presets, output as parsed JSON
// msg.payload is the array: [{name, aud, vol, rpt, clr, pat, dur, brt}, ...]

// To force a refresh (rare — usually not needed since publishes are automatic):
// publish {cmd:"getPresets"} to scout/$server/cmd


msg.topic = "scout/$server/cmd";
msg.payload = {cmd:"getPresets"};

return msg;