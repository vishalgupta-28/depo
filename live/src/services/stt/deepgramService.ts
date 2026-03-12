// import { createClient, LiveTranscriptionEvents } from "@deepgram/sdk";
// import { Config } from "../../config/config.js";
// import { broadcastTranscript } from "../../websocket/transcriptWS";

// // Validate Deepgram API key
// if (!Config.deepgramApiKey) {
//   console.error("DEEPGRAM_API_KEY is not set in environment variables!");
//   throw new Error("Deepgram API key is required");
// }

// console.log("Initializing Deepgram with API key:", Config.deepgramApiKey?.substring(0, 10) + "...");

// // Initialize Deepgram client with API key (v4.x SDK format)
// const deepgram = createClient(Config.deepgramApiKey);

// export function createDeepgramStream(roomName: string) {
//   console.log(`Creating Deepgram stream for room: ${roomName}`);
//   const live = deepgram.listen.live({
//     model: "nova-3",
//     language: "en",
//     diarize: true,
//     smart_format: true,
//     utterance: true,
//     // diarize: true,
//     // punctuate: true,
//     // interim_results: false,
//     utterance_end_ms: 1000,
//     // vad_events: true,
//     // Required for raw audio streaming
//     encoding: "linear16",
//     sample_rate: 48000,
//     channels: 1,
//   });

//   live.on(LiveTranscriptionEvents.Open, () => {
//     console.log(`Deepgram: connection established for room ${roomName}`);
//   });

//   live.on(LiveTranscriptionEvents.Transcript, (data) => {
//     const transcript = data.channel.alternatives[0].transcript;

//     if (transcript && transcript.trim().length > 0) {
//       // Check if we have speaker diarization data
//       const words = data.channel.alternatives[0].words;

//       if (words && words.length > 0) {
//         // Group words by speaker
//         const speakerSegments = groupWordsBySpeaker(words);

//         // Broadcast each speaker segment separately
//         speakerSegments.forEach(segment => {
//           const speakerLabel = `Speaker ${segment.speaker}`;
//           console.log(`[${speakerLabel}]: ${segment.text}`);
//           broadcastTranscript(roomName, speakerLabel, segment.text);
//         });
//       } else {
//         // Fallback: No speaker info available, send as unknown speaker
//         console.log(`[Unknown]: ${transcript}`);
//         broadcastTranscript(roomName, "Unknown", transcript);
//       }
//     }
//   });

//   live.on(LiveTranscriptionEvents.UtteranceEnd, () => {
//     console.log("Deepgram: utterance ended");
//   });

//   live.on(LiveTranscriptionEvents.Error, (err) => {
//     console.error("Deepgram error:", err);
//   });

//   live.on(LiveTranscriptionEvents.Close, () => {
//     console.log(`Deepgram: connection closed for room ${roomName}`);
//   });

//   return live;
// }

// interface SpeakerSegment {
//   speaker: number;
//   text: string;
// }

// function groupWordsBySpeaker(words: any[]): SpeakerSegment[] {
//   const segments: SpeakerSegment[] = [];
//   let currentSpeaker: number | null = null;
//   let currentText = "";

//   words.forEach((word) => {
//     const speaker = word.speaker ?? 0;

//     if (currentSpeaker === null) {
//       // First word
//       currentSpeaker = speaker;
//       currentText = word.punctuated_word || word.word;
//     } else if (speaker === currentSpeaker) {
//       // Same speaker, append word
//       currentText += " " + (word.punctuated_word || word.word);
//     } else {
//       // Speaker changed, save current segment and start new one
//       if (currentText.trim().length > 0) {
//         segments.push({
//           speaker: currentSpeaker,
//           text: currentText.trim()
//         });
//       }
//       currentSpeaker = speaker;
//       currentText = word.punctuated_word || word.word;
//     }
//   });

//   // Add the last segment
//   if (currentText.trim().length > 0 && currentSpeaker !== null) {
//     segments.push({
//       speaker: currentSpeaker,
//       text: currentText.trim()
//     });
//   }

//   return segments;
// }

// const deepgramStreams: Map<string, any> = new Map();

// export function processPCM(frame: any, roomName: string) {
//   // Create Deepgram stream for this room if it doesn't exist
//   if (!deepgramStreams.has(roomName)) {
//     const stream = createDeepgramStream(roomName);
//     deepgramStreams.set(roomName, stream);
//     console.log(`Created new Deepgram stream for room: ${roomName}`);
//   }

//   const stream = deepgramStreams.get(roomName);

//   // Send audio frame to Deepgram for transcription and diarization
//   if (stream && frame.data) {
//     try {
//       // Send the audio data buffer to Deepgram
//       stream.send(frame.data);
//       // console.log(`Sent audio frame: ${frame.data.byteLength} bytes, ${frame.sampleRate}Hz, ${frame.channels} channel(s)`);
//     } catch (err) {
//       console.error(`Error sending audio to Deepgram for room ${roomName}:`, err);
//     }
//   }
// }

// export function closeDeepgramStream(roomName: string) {
//   const stream = deepgramStreams.get(roomName);
//   if (stream) {
//     stream.finish();
//     deepgramStreams.delete(roomName);
//     console.log("Deepgram stream closed for room:", roomName);
//   }
// }