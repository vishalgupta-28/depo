// import { WebSocketServer, WebSocket } from "ws";
// import { Server } from "http";

// let wsServer: WebSocketServer | null = null;

// interface TranscriptMessage {
//   type: "transcript";
//   roomName: string;
//   speaker: string;
//   text: string;
//   timestamp: number;
// }

// interface ClientData {
//   roomName?: string;
// }

// export function initTranscriptWS(server: Server): WebSocketServer {
//   if (wsServer) {
//     console.warn("TranscriptWS already initialized");
//     return wsServer;
//   }

//   wsServer = new WebSocketServer({ server, path: "/ws/transcript" });

//   wsServer.on("connection", (ws: WebSocket) => {
//     console.log("New transcript WebSocket client connected");

//     // Initialize client data
//     const clientData: ClientData = {};

//     ws.send(JSON.stringify({
//       type: "welcome",
//       message: "Connected to transcript WebSocket server"
//     }));

//     ws.on("message", (data: Buffer) => {
//       try {
//         const message = JSON.parse(data.toString());

//         // Handle room subscription
//         if (message.type === "subscribe" && message.roomName) {
//           clientData.roomName = message.roomName;
//           console.log(`Client subscribed to room: ${message.roomName}`);

//           ws.send(JSON.stringify({
//             type: "subscribed",
//             roomName: message.roomName
//           }));
//         }
//       } catch (err) {
//         console.error("Error processing WebSocket message:", err);
//       }
//     });

//     ws.on("close", () => {
//       console.log("Transcript WebSocket client disconnected");
//     });

//     ws.on("error", (err) => {
//       console.error("WebSocket error:", err);
//     });

//     // Store client data
//     (ws as any).clientData = clientData;
//   });

//   console.log("TranscriptWS initialized on path /ws/transcript");
//   return wsServer;
// }

// export function broadcastTranscript(roomName: string, speaker: string, text: string): void {
//   if (!wsServer) {
//     console.warn("TranscriptWS not initialized, cannot broadcast");
//     return;
//   }

//   const message: TranscriptMessage = {
//     type: "transcript",
//     roomName,
//     speaker,
//     text,
//     timestamp: Date.now()
//   };

//   const messageStr = JSON.stringify(message);
//   let successCount = 0;
//   let errorCount = 0;

//   wsServer.clients.forEach((client: WebSocket) => {
//     // Only send to clients in OPEN state
//     if (client.readyState === WebSocket.OPEN) {
//       const clientData = (client as any).clientData as ClientData | undefined;

//       // Send to all clients or only to those subscribed to this room
//       if (!clientData?.roomName || clientData.roomName === roomName) {
//         try {
//           client.send(messageStr);
//           successCount++;
//         } catch (err) {
//           console.error("Error sending transcript to client:", err);
//           errorCount++;
//         }
//       }
//     }
//   });

//   if (successCount > 0 || errorCount > 0) {
//     console.log(`Broadcast transcript for room ${roomName}: ${successCount} sent, ${errorCount} failed`);
//   }
// }

// export function getConnectedClientsCount(): number {
//   return wsServer?.clients.size ?? 0;
// }
