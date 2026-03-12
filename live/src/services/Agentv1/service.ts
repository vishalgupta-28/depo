import { depositionGraph } from "./graph/depositionGraph";
import { TranscriptEntry, RedFlag, FollowUpQuestion, MatchedQuestion, AgentState } from "./types/agentState";
import { WebsocketServer } from "../../websocket/websocketService";

export class AgentV1Service {
  private websocketService: WebsocketServer;

  constructor(websocketService: WebsocketServer) {
    this.websocketService = websocketService;
  }

  public async processTranscript(
    roomName: string,
    currentBatch: Array<{ speaker: string, content: string }>,
    fullHistory: Array<{ speaker: string, content: string }>,
    caseId: string
  ) {
    try {
      console.log(`[AgentV1] Processing transcript for room ${roomName}, caseId: ${caseId}`);
      console.log(`[AgentV1] Batch size: ${currentBatch.length}, History size: ${fullHistory.length}`);

      // Convert to TranscriptEntry format
      const batchEntries: TranscriptEntry[] = currentBatch.map((h, idx) => ({
        id: `${roomName}_${Date.now()}_${idx}`,
        speaker: h.speaker === "S1" ? "S1" : "S2",
        content: h.content,
        timestamp: Date.now(),
        turnNumber: fullHistory.length - currentBatch.length + idx + 1
      }));

      const historyEntries: TranscriptEntry[] = fullHistory.map((h, idx) => ({
        id: `${roomName}_hist_${idx}`,
        speaker: h.speaker === "S1" ? "S1" : "S2",
        content: h.content,
        timestamp: Date.now(), // Approximate
        turnNumber: idx + 1
      }));

      console.log(`[AgentV1] Invoking graph...`);

      // Invoke the graph
      const result = await depositionGraph.invoke({
        roomName,
        caseId,
        currentBatch: batchEntries,
        transcriptHistory: historyEntries,
        activeRedFlags: [], // In a real app, we'd persist this state
        intentAnalysis: null,
        matchedQuestions: [],
        relevantDocs: [],
        newRedFlags: [],
        suggestedFollowUps: [],
        shouldContinue: true,
        skipReason: null,
        output: { matchedQuestion: null, redFlags: [], followUps: [], analysisNotes: "" }
      });

      console.log(`[AgentV1] Graph completed. Result keys:`, Object.keys(result));

      const output = result.output as AgentState['output'];
      console.log(`[AgentV1] Output: redFlags=${output.redFlags?.length || 0}, followUps=${output.followUps?.length || 0}, notes="${output.analysisNotes?.substring(0, 50) || ''}..."`);

      // Broadcast results to frontend
      if (output.redFlags && output.redFlags.length > 0) {
        console.log(`[AgentV1] Broadcasting ${output.redFlags.length} red flags`);
        this.websocketService.broadcastRedFlags(roomName, output.redFlags);
      }

      if (output.followUps && output.followUps.length > 0) {
        console.log(`[AgentV1] Broadcasting ${output.followUps.length} follow-ups`);
        this.websocketService.broadcastFollowUps(roomName, output.followUps);
      }

      if (output.matchedQuestion) {
        console.log(`[AgentV1] Broadcasting matched question`);
        this.websocketService.broadcastQuestionMatch(roomName, output.matchedQuestion);
      }

    } catch (error) {
      console.error("[AgentV1] Error processing transcript:", error);
    }
  }
}
