import { Request, Response } from "express";
import { randomUUID } from "crypto";
import { SessionService } from "../services/sessions/sessionService";
import { WebsocketServer } from "../websocket/websocketService";
import { LivekitService } from "../services/livekit/livekit";
import { Session } from "../services/sessions/types";
import { Config } from "../config/config";
import { logger } from "../utils/logger";

export class SessionController {
    private sessionService: SessionService;
    private websocketService: WebsocketServer;
    private livekitService: LivekitService;

    constructor(sessionService: SessionService, websocketService: WebsocketServer, livekitService: LivekitService) {
        this.sessionService = sessionService
        this.websocketService = websocketService;
        this.livekitService = livekitService;
    }

    async startSession(req: Request, res: Response) {

        //  first get userId, and some more user info from the request
        try {
            const { caseId } = req.body;
            const sessionId = randomUUID();
            const session: Session = this.sessionService.createSession(sessionId);
            if (!session) {
                return res.status(400).json({ error: "Failed to create session" });
            }
            const roomName = session.roomName;
            session.room = this.livekitService.createRoom(roomName);

            const lawyerJwt = await this.livekitService.createLawyerToken(roomName, `lawyer_${sessionId}`, 3600);
            const backendJwt = await this.livekitService.createBackendToken(roomName, `backend_${sessionId}`, 3600);

            await this.livekitService.connectToRoom(session.room, roomName, backendJwt);

            return res.json({
                sessionId,
                roomName,
                caseId, // Return caseId
                livekitUrl: Config.livekitUrl,
                tokens: {
                    lawyer: lawyerJwt,
                },
                websocketServerUrl: Config.websocketServerUrl,
                message: "Session started and backend connected to room"
            });
        } catch (error) {
            logger.error({ error }, "Error starting session");
            return res.status(500).json({ error: "Failed to start session" });
        }
    }

    async sessionStatus(req: Request, res: Response) {
        const { sessionId } = req.params;
        const session = this.sessionService.getSession(sessionId);

        if (!session) {
            return res.status(404).json({ error: "Session not found" });
        }
        return res.json({
            sessionId,
            roomName: session.roomName,
            status: session.status,
            createdAt: session.createdAt
        });
    }

    async endSession(req: Request, res: Response) {
        const { sessionId } = req.params;
        const session = this.sessionService.getSession(sessionId);
        if (!session) {
            return res.status(404).json({ error: "Session not found" });
        }
        this.sessionService.endSession(sessionId);
        await session.room?.disconnect();
        this.websocketService.closeConnection(session.roomName);
        return res.json({
            message: "Session ended successfully",
            sessionId,
            roomName: session.roomName
        });
    }
}