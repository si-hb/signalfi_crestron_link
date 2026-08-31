/*

Example payload returned from 'getNodes' command:

[{"path":"scouts","members":6,"busy":0,"index":0},{"path":"symphony/signalfi/dut","members":1,"busy":0,"index":1}]

*/

msg.topic = "scout/$server/cmd";
msg.payload = { cmd: "getNodes" };

return msg;