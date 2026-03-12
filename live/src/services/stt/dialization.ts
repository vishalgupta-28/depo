import { RealtimeClient } from "@speechmatics/real-time-client";
import { Config } from "../../config/config";
// import { broadcastTranscript } from "../../websocket/transcriptWS";
import { createSpeechmaticsJWT } from "@speechmatics/auth";
import { WebsocketServer } from "../../websocket/websocketService";
import { LiveAgentService } from "../agent/liveAgent.service";
import { AgentV1Service } from "../Agentv1/service";

export class DiarizationService {
    private streams: Map<string, RealtimeClient>;
    // Buffer structure: roomName -> speakerId -> words[]
    private sentenceBuffers: Map<string, Map<string, string[]>>;
    // Track the last active speaker per room (for punctuation without speaker info)
    private currentSpeaker: Map<string, string>;
    // Sentence-ending punctuation that triggers a flush
    private readonly SENTENCE_ENDING_PUNCTUATION = ['.', '!', '?'];
    private websocketService: WebsocketServer;
    private liveAgentService: LiveAgentService;
    private agentV1Service: AgentV1Service;

    // History buffer: roomName -> list of {speaker, content}
    private transcriptHistory: Map<string, Array<{ speaker: string, content: string }>>;
    // Counter for triggering agent: roomName -> count
    private transcriptCounter: Map<string, number>;
    // Track last transcript time for silence detection: roomName -> timestamp
    private lastTranscriptTime: Map<string, number>;

    constructor(websocketService: WebsocketServer, liveAgentService: LiveAgentService, agentV1Service: AgentV1Service) {
        if (!Config.speechmaticsApiKey) {
            console.error("SPEECHMATICS_API_KEY is not set!");
            throw new Error("SPEECHMATICS_API_KEY is not set!");
        }
        this.streams = new Map();
        this.sentenceBuffers = new Map();
        this.currentSpeaker = new Map();
        this.websocketService = websocketService;
        this.liveAgentService = liveAgentService;
        this.agentV1Service = agentV1Service;
        this.transcriptHistory = new Map();
        this.transcriptCounter = new Map();
        this.lastTranscriptTime = new Map();
    }

    private connecting: Map<string, Promise<RealtimeClient>> = new Map();

    public async createAndStartClient(roomName: string): Promise<RealtimeClient> {
        try {
            if (this.streams.has(roomName)) {
                // console.log(`Speechmatics: client already exists for room ${roomName}`);
                return this.streams.get(roomName)!;
            }

            // Check if a connection is already in progress
            if (this.connecting.has(roomName)) {
                console.log(`Speechmatics: waiting for existing connection for room ${roomName}`);
                return this.connecting.get(roomName)!;
            }

            console.log(`Speechmatics: creating new client for room ${roomName}`);
            const self = this;
            const connectPromise = (async () => {
                const client = new RealtimeClient();

                console.log(`Speechmatics: adding listener for room ${roomName}`);
                self.addListener(client, roomName);

                const jwt = await createSpeechmaticsJWT({
                    type: "rt",
                    apiKey: Config.speechmaticsApiKey,
                    ttl: 3600, // 1 hour
                });

                // Start the client
                await client.start(jwt, {
                    transcription_config: {
                        language: "en",
                        diarization: "speaker",
                        operating_point: "enhanced",
                        max_delay: 0.7, // Reduced delay for faster transcription
                        enable_partials: true, // Get partial results for lower latency feel
                        transcript_filtering_config: {
                            remove_disfluencies: true,
                        },
                    },
                    audio_format: {
                        type: "raw",
                        encoding: "pcm_s16le", // Linear 16-bit PCM
                        sample_rate: 48000,
                        // Speechmatics expects raw PCM
                    }
                });

                // Store client only after successful start
                self.streams.set(roomName, client);
                // Initialize buffers for this room
                self.sentenceBuffers.set(roomName, new Map());
                console.log(`Speechmatics: connection established for room ${roomName}`);
                return client;
            })();

            this.connecting.set(roomName, connectPromise);

            try {
                const client = await connectPromise;
                return client;
            } finally {
                this.connecting.delete(roomName);
            }

        } catch (error) {
            console.error(`Failed to create Speechmatics client for room ${roomName}:`, error);
            this.connecting.delete(roomName);
            throw error;
        }
    }

    private addListener(client: RealtimeClient, roomName: string) {
        const self = this;
        client.addEventListener("receiveMessage", ({ data }: any) => {
            if (data.message === "AddTranscript") {
                // console.log("Speechmatics transcript:", JSON.stringify(data, null, 2));
                if (data.results && data.results.length > 0) {
                    data.results.forEach((result: any) => {
                        if (result.type === "word" && result.alternatives && result.alternatives.length > 0) {
                            const alt = result.alternatives[0];
                            const speaker = alt.speaker || "Unknown";
                            const content = alt.content;
                            const confidence = alt.confidence;

                            // Only process if confidence is reasonable
                            if (confidence > 0.5) {
                                self.addWordToBuffer(roomName, speaker, content);
                            }
                        } else if (result.type === "punctuation" && result.alternatives && result.alternatives.length > 0) {
                            const alt = result.alternatives[0];
                            const content = alt.content;
                            self.handlePunctuation(roomName, content);
                        }
                    });
                }
            } else if (data.message === "EndOfTranscript") {
                // Flush all remaining buffers when transcript ends
                self.flushAllBuffers(roomName);
                console.log(`Speechmatics: End of transcript for room ${roomName}`);
            } else if (data.message === "Error") {
                console.error(`Speechmatics error for room ${roomName}:`, data);
            }
        });
    }

    public async processAudioFrame(frame: any, roomName: string) {
        try {
            if (!this.streams.has(roomName)) {
                await this.createAndStartClient(roomName);
            }
            const client = this.streams.get(roomName);
            if (client && frame.data) {
                try {
                    client.sendAudio(frame.data);
                } catch (err) {
                    console.error(`Error sending audio to Speechmatics for room ${roomName}:`, err);
                }
            }
        } catch (error) {
            console.error(`Failed to process audio frame for room ${roomName}:`, error);
            throw error;
        }
    }

    /**
     * Get or create a buffer for a specific room and speaker
     */
    private getOrCreateBuffer(roomName: string, speakerId: string): string[] {
        let roomBuffers = this.sentenceBuffers.get(roomName);
        if (!roomBuffers) {
            roomBuffers = new Map();
            this.sentenceBuffers.set(roomName, roomBuffers);
        }

        if (!roomBuffers.has(speakerId)) {
            roomBuffers.set(speakerId, []);
        }

        return roomBuffers.get(speakerId)!;
    }

    /**
     * Add a word to the buffer for a specific speaker
     */
    private addWordToBuffer(roomName: string, speakerId: string, word: string) {
        const buffer = this.getOrCreateBuffer(roomName, speakerId);
        buffer.push(word);
        // Update current speaker for this room
        this.currentSpeaker.set(roomName, speakerId);
    }

    /**
     * Check if punctuation is sentence-ending
     */
    private isSentenceEnding(punctuation: string): boolean {
        return this.SENTENCE_ENDING_PUNCTUATION.includes(punctuation.trim());
    }

    /**
     * Flush a sentence for a specific speaker (send it and clear buffer)
     */
    private flushSentence(roomName: string, speakerId: string, punctuation: string) {
        const buffer = this.getOrCreateBuffer(roomName, speakerId);

        if (buffer.length === 0) {
            // No words to send, just add punctuation if it's sentence-ending
            if (this.isSentenceEnding(punctuation)) {
                this.websocketService.broadcastTranscript(roomName, speakerId, punctuation + " ");
            }
            return;
        }

        // Join words with spaces and add punctuation
        const sentence = buffer.join(" ") + punctuation;

        // Send complete sentence
        this.websocketService.broadcastTranscript(roomName, speakerId, sentence + " ");

        // --- AgentV1 Integration ---

        // 1. Update History
        if (!this.transcriptHistory.has(roomName)) {
            this.transcriptHistory.set(roomName, []);
        }
        const history = this.transcriptHistory.get(roomName)!;
        history.push({ speaker: speakerId, content: sentence });

        // Maintain reasonable history size (e.g., last 20) to prevent memory leaks
        if (history.length > 20) {
            history.shift();
        }

        // 2. Update Counter & Time
        const currentCount = (this.transcriptCounter.get(roomName) || 0) + 1;
        this.transcriptCounter.set(roomName, currentCount);
        this.lastTranscriptTime.set(roomName, Date.now());

        // 3. Trigger AgentV1 if conditions met
        if (this.shouldTriggerAgent(roomName, history)) {
            // Get relevant history (e.g., last 10 items for context)
            const contextWindow = history.slice(-10);
            const caseId = this.websocketService.getCaseIdForRoom(roomName) || roomName;

            // Invoke AgentV1
            this.agentV1Service.processTranscript(roomName, contextWindow, history, caseId);
        }

        // Send to Live Agent (DEPRECATED - Removed as per instruction)
        // const caseId = this.websocketService.getCaseIdForRoom(roomName) || roomName;
        // this.liveAgentService.onTranscript(roomName, sentence, caseId, speakerId);

        // Clear the buffer
        buffer.length = 0;
    }

    /**
     * Handle punctuation - flush sentence if it's sentence-ending
     */
    private handlePunctuation(roomName: string, punctuation: string) {
        // Determine which speaker this punctuation belongs to
        // Use current speaker if available, otherwise use "Unknown"
        const speakerId = this.currentSpeaker.get(roomName) || "Unknown";

        // Add punctuation to buffer (for mid-sentence punctuation like commas)
        const buffer = this.getOrCreateBuffer(roomName, speakerId);

        if (this.isSentenceEnding(punctuation)) {
            // Sentence-ending punctuation: flush the sentence
            this.flushSentence(roomName, speakerId, punctuation);
        } else {
            // Mid-sentence punctuation (comma, semicolon, etc.): add to buffer
            // If buffer is empty, just add the punctuation
            if (buffer.length === 0) {
                buffer.push(punctuation);
            } else {
                // Add punctuation to the last word in buffer
                const lastWord = buffer[buffer.length - 1];
                buffer[buffer.length - 1] = lastWord + punctuation;
            }
        }
    }

    /**
     * Flush all remaining buffers for a room (useful on transcript end)
     */
    private flushAllBuffers(roomName: string) {
        const roomBuffers = this.sentenceBuffers.get(roomName);
        if (!roomBuffers) {
            return;
        }
        const self = this;

        roomBuffers.forEach((buffer, speakerId) => {
            if (buffer.length > 0) {
                // Send remaining words as a sentence (without punctuation)
                const sentence = buffer.join(" ");
                self.websocketService.broadcastTranscript(roomName, speakerId, sentence + " ");
                buffer.length = 0;
            }
        });
    }

    /**
     * Clear all buffers for a room
     */
    private clearBuffers(roomName: string) {
        this.sentenceBuffers.delete(roomName);
        this.currentSpeaker.delete(roomName);
        this.transcriptHistory.delete(roomName);
        this.transcriptHistory.delete(roomName);
        this.transcriptCounter.delete(roomName);
        this.lastTranscriptTime.delete(roomName);
    }

    private shouldTriggerAgent(roomName: string, history: Array<{ speaker: string, content: string }>): boolean {
        // 1. Minimum Speakers Check
        const uniqueSpeakers = new Set(history.map(h => h.speaker));
        if (uniqueSpeakers.size < 2) {
            return false;
        }

        // 2. Dialogue Pairs Check (Speaker 1 -> Speaker 2)
        // We look for alternating patterns or sufficient exchanges
        // Simple heuristic: at least 4 turns (S1, S2, S1, S2) implies 2 pairs
        if (history.length < 4) {
            return false;
        }

        // 3. Silence Detection (Relax Time)
        const lastTime = this.lastTranscriptTime.get(roomName) || 0;
        const timeSinceLast = Date.now() - lastTime;
        const isSilence = timeSinceLast > 3000; // 3 seconds

        // Trigger if we have enough history AND (it's been a while OR we hit a pair boundary)
        // For now, let's stick to the user's request:
        // "trigger if minimum two speaker are talking and their talking has atleat 2-4 pairs"
        // "also can be trigger if there is a good relax time"

        // Let's define a "batch" as roughly 4-6 turns.
        // We trigger if:
        // (History length is sufficient) AND ( (New batch of ~4 turns) OR (Silence detected) )

        const currentCount = this.transcriptCounter.get(roomName) || 0;

        // Trigger every 4 turns (approx 2 pairs)
        const isBatchComplete = currentCount % 4 === 0;

        return isBatchComplete || isSilence;
    }

    public closeClient(roomName: string) {
        const client = this.streams.get(roomName);
        if (client) {
            try {
                // Flush any remaining buffers before closing
                this.flushAllBuffers(roomName);

                client.stopRecognition();
                this.streams.delete(roomName);
                this.clearBuffers(roomName);
                console.log("Speechmatics stream closed for room:", roomName);
            } catch (err) {
                console.error("Error closing Speechmatics stream:", err);
            }
        }
    }

    /**
     * Close all active streams (useful for graceful shutdown)
     */
    public closeAllClients() {
        const roomNames = Array.from(this.streams.keys());
        roomNames.forEach(roomName => this.closeClient(roomName));
        console.log(`Closed all ${roomNames.length} Speechmatics streams`);
    }
}