// room.on(RoomEvent.TrackSubscribed, (
//         track: RemoteTrack,
//         _publication: RemoteTrackPublication,
//         participant: RemoteParticipant
//     ) => {
//         console.log(`Subscribed to ${track.kind} track from ${participant.identity}`);

//         if (track.kind === TrackKind.KIND_AUDIO) {
//             console.log("Processing audio track from participant:", participant.identity);

//             const audioStream = new AudioStream(track);

//             // Process audio frames asynchronously
//             (async () => {
//                 try {
//                     for await (const frame of audioStream) {
//                         processPCM(frame, roomName, participant.identity);
//                     }
//                 } catch (err) {
//                     console.error("Audio stream error:", err);
//                 }
//             })();
//         }
//     });