import { Room } from "@livekit/rtc-node";

export interface Session {
    sessionId: string;
    roomName: string;
    status: string;
    createdAt: number;
    room?: Room;
}