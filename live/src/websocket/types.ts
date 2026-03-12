export interface TranscriptMessageType {
    type: string;
    roomName: string;  // change to sessionID later
    speaker: string;
    text: string;
    timestamp: number;
}