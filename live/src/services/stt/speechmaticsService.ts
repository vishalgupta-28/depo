// import { RealtimeClient } from "@speechmatics/real-time-client";
// import { createSpeechmaticsJWT } from "@speechmatics/auth";
// import { Config } from "../../config/config.js";
// import { broadcastTranscript } from "../../websocket/transcriptWS";

// // Map to store Speechmatics streams for each room
// const speechmaticsStreams: Map<string, RealtimeClient> = new Map();

// export async function createSpeechmaticsStream(roomName: string) {
//     console.log(`Creating Speechmatics stream for room: ${roomName}`);

//     if (!Config.speechmaticsApiKey) {
//         console.error("SPEECHMATICS_API_KEY is not set!");
//         return null;
//     }

//     try {
//         const client = new RealtimeClient();

//         // Handle transcript messages
//         client.addEventListener("receiveMessage", ({ data }: any) => {
//             if (data.message === "AddTranscript") {
//                 // console.log("Speechmatics transcript:", JSON.stringify(data, null, 2));

//                 if (data.results && data.results.length > 0) {
//                     data.results.forEach((result: any) => {
//                         if (result.type === "word" && result.alternatives && result.alternatives.length > 0) {
//                             const alt = result.alternatives[0];
//                             const speaker = alt.speaker || "Unknown";
//                             const content = alt.content;
//                             const confidence = alt.confidence;

//                             // Only broadcast if confidence is reasonable
//                             if (confidence > 0.5) {
//                                 // console.log(`[${speaker}]: ${content}`);
//                                 // We broadcast word by word or segment by segment
//                                 // For better UI, we might want to buffer, but for now let's send words
//                                 // Actually, let's try to reconstruct sentences or just send words
//                                 // The frontend appends text, so sending words is fine
//                                 broadcastTranscript(roomName, speaker, content + " ");
//                             }
//                         } else if (result.type === "punctuation" && result.alternatives && result.alternatives.length > 0) {
//                             const alt = result.alternatives[0];
//                             const content = alt.content;
//                             // Broadcast punctuation
//                             broadcastTranscript(roomName, "Punctuation", content + " ");
//                         }
//                     });
//                 }
//             } else if (data.message === "EndOfTranscript") {
//                 console.log(`Speechmatics: End of transcript for room ${roomName}`);
//             } else if (data.message === "Error") {
//                 console.error(`Speechmatics error for room ${roomName}:`, data);
//             }
//         });

//         // Generate JWT for authentication
//         const jwt = await createSpeechmaticsJWT({
//             type: "rt",
//             apiKey: Config.speechmaticsApiKey,
//             ttl: 3600, // 1 hour
//         });

//         // Start the client
//         await client.start(jwt, {
//             transcription_config: {
//                 language: "en",
//                 diarization: "speaker",
//                 operating_point: "enhanced",
//                 max_delay: 2.0, // Slightly higher delay for better accuracy
//                 enable_partials: true, // Get partial results for lower latency feel
//                 transcript_filtering_config: {
//                     remove_disfluencies: true,
//                 },
//             },
//             audio_format: {
//                 type: "raw",
//                 encoding: "pcm_s16le", // Linear 16-bit PCM
//                 sample_rate: 48000,
//                 // Speechmatics expects raw PCM
//             }
//         });

//         console.log(`Speechmatics: connection established for room ${roomName}`);
//         return client;

//     } catch (error) {
//         console.error(`Failed to initialize Speechmatics for room ${roomName}:`, error);
//         return null;
//     }
// }

// export async function processAudioFrame(frame: any, roomName: string) {
//     // Create Speechmatics stream for this room if it doesn't exist
//     if (!speechmaticsStreams.has(roomName)) {
//         const stream = await createSpeechmaticsStream(roomName);
//         if (stream) {
//             speechmaticsStreams.set(roomName, stream);
//         }
//     }

//     const client = speechmaticsStreams.get(roomName);

//     // Send audio frame to Speechmatics
//     if (client && frame.data) {
//         try {
//             // Send the audio data buffer
//             // Speechmatics client.sendAudio accepts Buffer or Uint8Array
//             client.sendAudio(frame.data);
//         } catch (err) {
//             console.error(`Error sending audio to Speechmatics for room ${roomName}:`, err);
//         }
//     }
// }

// export function closeSpeechmaticsStream(roomName: string) {
//     const client = speechmaticsStreams.get(roomName);
//     if (client) {
//         try {
//             client.stopRecognition();
//             speechmaticsStreams.delete(roomName);
//             console.log("Speechmatics stream closed for room:", roomName);
//         } catch (err) {
//             console.error("Error closing Speechmatics stream:", err);
//         }
//     }
// }
