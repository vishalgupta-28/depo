/**
 * Session Types
 * Types for LiveKit session management and transcription
 */

export interface StartSessionResponse {
  sessionId: string
  roomName: string
  caseId?: string
  livekitUrl: string
  tokens: {
    lawyer: string
    backend: string
  }
}

export interface TranscriptMessage {
  type: 'transcript'
  text: string
  speaker: string
  roomName: string
  timestamp: number
}

export interface RedFlagMessage {
  type: 'redflag'
  data: {
    detected: boolean
    reasoning: string
    severity: 'low' | 'medium' | 'high'
    relevant_docs: string[]
  }
}

export interface FollowUpMessage {
  type: 'follow_up'
  data: {
    question: string
    answer: string
  }
}

export interface QuestionAskedMessage {
  type: 'question_asked'
  questionId: string
}

export type WebSocketMessage = TranscriptMessage | RedFlagMessage | FollowUpMessage | QuestionAskedMessage;

export interface SessionStatus {
  isConnected: boolean
  isStreaming: boolean
  error: string | null
}

export interface LiveKitConnectionConfig {
  url: string
  token: string
  roomName: string
}

export type SessionState = 'idle' | 'connecting' | 'connected' | 'streaming' | 'disconnected' | 'error'
