import { RealtimeClient } from "@speechmatics/real-time-client";
import https from "node:https";

const apiKey = process.env.SPEECHMATICS_API_KEY || "your-api-key-here";
const client = new RealtimeClient();
const streamURL = "https://media-ice.musicradio.com/LBCUKMP3";

async function transcribe() {
  try {
    // Print transcript as we receive it in JSON format to see diarization data
    client.addEventListener("receiveMessage", ({ data }) => {
      if (data.message === "AddTranscript") {
        console.log(JSON.stringify(data, null, 2));
      } else if (data.message === "EndOfTranscript") {
        console.log(JSON.stringify(data, null, 2));
        process.exit(0);
      } else if (data.message === "Error") {
        console.log(JSON.stringify(data, null, 2));
        process.exit(1);
      }
    });

    // Use API key directly (modern Speechmatics clients support this)
    await client.start(apiKey, {
      transcription_config: {
        language: "en",
        "diarization": "speaker",
        operating_point: "enhanced",
        max_delay: 4.0,
        transcript_filtering_config: {
          remove_disfluencies: true,
        },
      },
    });

    const stream = https.get(streamURL, (response) => {
      // Handle the response stream
      response.on("data", (chunk) => {
        client.sendAudio(chunk);
      });

      response.on("end", () => {
        console.log("Stream ended");
        client.stopRecognition({ noTimeout: true });
      });

      response.on("error", (error) => {
        console.error("Stream error:", error);
        client.stopRecognition();
      });
    });

    stream.on("error", (error) => {
      console.error("Request error:", error);
      client.stopRecognition();
    });
  } catch (err) {
    console.error("Transcribe error:", err);
    process.exit(1);
  }
}

transcribe();