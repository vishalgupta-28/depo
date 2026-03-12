import { Session } from "./types";

export class SessionService {

    private sessions: Map<string, Session>;

    constructor() {
        this.sessions = new Map();
    }

    createSession(sessionId: string) {
        if (!this.sessions.has(sessionId)) {
            const roomName = `session_${sessionId}`;
            const session = {
                sessionId,
                roomName,
                status: "active",
                createdAt: Date.now(),
            };
            this.sessions.set(sessionId, session);
            return session;
        }
        return this.sessions.get(sessionId)!;
    }

    getSession(sessionId: string) {
        if (!this.sessions.has(sessionId)) {
            return null;
        }
        return this.sessions.get(sessionId)!;
    }

    endSession(sessionId: string) {
        if (!this.sessions.has(sessionId)) {
            return null;
        }
        const session = this.sessions.get(sessionId)!;
        session.status = "ended";
        return session;
    }
}