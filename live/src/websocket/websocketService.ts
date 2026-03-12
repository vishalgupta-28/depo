import { Server } from "http";
import { WebSocketServer, WebSocket } from "ws";
import { logger } from "../utils/logger";
import { TranscriptMessageType } from "./types";
import { RedFlag, FollowUpQuestion, MatchedQuestion } from "../services/Agentv1/types/agentState";


export class WebsocketServer {
    wsServer: WebSocketServer | null = null;
    WSClientsStore: Map<string, WebSocket> = new Map();
    roomCaseMap: Map<string, string> = new Map();

    constructor(server: Server, path: string) {
        this.wsServer = new WebSocketServer({ server, path });  // create ws server
        this.initializeWS();
        logger.info(`WebSocket server initialized on path: ${path}`);
    }

    // public static getInstance(server: Server, path: string): WebsocketServer {
    //     if(!this.instance) {
    //         this.instance = new WebsocketService(server, path);
    //     }
    //     return this.instance;
    // }

    private initializeWS() {
        const self = this;
        let roomName: string | null = null;
        this.wsServer?.on("connection", (ws: WebSocket) => {
            ws.send(JSON.stringify({
                type: "welcome",
                message: "Connected to transcript WebSocket server"
            }));
            ws.on("message", (data: Buffer) => {
                try {
                    const message = JSON.parse(data.toString());
                    if (message.type === "subscribe" && message.roomName) {
                        roomName = message.roomName as string;
                        self.WSClientsStore.set(roomName, ws);

                        if (message.caseId) {
                            self.roomCaseMap.set(roomName, message.caseId);
                            logger.info({ roomName, caseId: message.caseId }, "Associated room with caseId");
                        }

                        logger.info(`Client subscribed to session: ${message.roomName}`);

                        ws.send(JSON.stringify({
                            type: "subscribed",
                            roomName: message.roomName
                        }));
                    }
                } catch (error) {
                    logger.error({ error }, `Error processing message from ${ws.url}:`);
                }
            });

            ws.on("close", () => {
                logger.info("Transcript WebSocket client disconnected");
                self.closeConnection(roomName as string);
            });

            ws.on("error", (err) => {
                logger.error({ error: err }, "WebSocket error:");
                self.closeConnection(roomName as string);
            });

        })
    }

    public broadcastTranscript(roomName: string, speaker: string, transcript: string) {
        const ws = this.WSClientsStore.get(roomName);
        if (!ws) {
            logger.error(`WebSocket client not found for session: ${roomName}`);
            return;
        }
        if (ws.readyState !== WebSocket.OPEN) {
            logger.error(`WebSocket client is not open for session: ${roomName}`);
            return;
        }

        const message: TranscriptMessageType = {
            type: "transcript",
            roomName,
            speaker,
            text: transcript,
            timestamp: Date.now()
        };

        try {
            ws.send(JSON.stringify(message));
            logger.info(`Transcript broadcasted to session: ${roomName}`);
        } catch (error) {
            logger.error({ error }, `Error broadcasting transcript to session: ${roomName}`);
        }
    }

    public broadcast(roomName: string, message: any) {
        const ws = this.WSClientsStore.get(roomName);
        if (!ws) {
            logger.error(`WebSocket client not found for session: ${roomName}`);
            return;
        }
        if (ws.readyState !== WebSocket.OPEN) {
            logger.error(`WebSocket client is not open for session: ${roomName}`);
            return;
        }

        try {
            ws.send(JSON.stringify(message));
            logger.info({ type: message.type }, `Message broadcasted to session: ${roomName}`);
        } catch (error) {
            logger.error({ error }, `Error broadcasting message to session: ${roomName}`);
        }
    }

    public closeConnection(roomName: string) {
        const ws = this.WSClientsStore.get(roomName);
        if (!ws) {
            logger.error(`WebSocket client not found for session: ${roomName}`);
            return;
        }
        ws.close();
        this.WSClientsStore.delete(roomName);
        this.roomCaseMap.delete(roomName);
        logger.info(`WebSocket connection closed for session: ${roomName}`);
    }

    public getCaseIdForRoom(roomName: string): string | undefined {
        return this.roomCaseMap.get(roomName);
    }

    public broadcastRedFlags(roomName: string, redFlags: RedFlag[]) {
        // Transform to match frontend expected format
        redFlags.forEach(rf => {
            this.broadcast(roomName, {
                type: "redflag",
                data: {
                    detected: true,
                    reasoning: rf.description,
                    severity: rf.severity === "critical" ? "high" : rf.severity,
                    relevant_docs: []
                }
            });
        });
    }

    public broadcastFollowUps(roomName: string, followUps: FollowUpQuestion[]) {
        // Transform to match frontend expected format
        followUps.forEach(fu => {
            this.broadcast(roomName, {
                type: "follow_up",
                data: {
                    question: fu.question,
                    answer: fu.purpose || ""
                }
            });
        });
    }

    public broadcastQuestionMatch(roomName: string, question: MatchedQuestion) {
        // Frontend expects 'question_asked' with questionId
        if (question.questionId) {
            this.broadcast(roomName, {
                type: "question_asked",
                questionId: question.questionId
            });
        }
    }
}