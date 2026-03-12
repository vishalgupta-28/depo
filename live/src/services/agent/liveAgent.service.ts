import { agentGraph } from "./graph";
import { connectToDB } from "../../db/db";
import * as schema from "../../db/schema/schema";
import { eq } from "drizzle-orm";
import { logger } from "../../utils/logger";
import { NodePgDatabase } from "drizzle-orm/node-postgres";
import { Config } from "../../config/config";

export class LiveAgentService {
  private db: NodePgDatabase<typeof schema> | null = null;
  private transcriptBuffers: Map<
    string,
    { text: string; speakerId: string }[]
  > = new Map();

  constructor() {
    this.initDB();
  }

  private async initDB() {
    try {
      this.db = await connectToDB(Config.databaseUrl);
    } catch (error) {
      logger.error({ error }, "Failed to connect to DB in LiveAgentService");
    }
  }

  public async onTranscript(
    roomName: string,
    transcript: string,
    caseId: string,
    speakerId: string = "Unknown"
  ) {
    if (!this.db) {
      logger.warn("DB not initialized, skipping agent processing");
      return;
    }

    // Buffer the transcript
    if (!this.transcriptBuffers.has(roomName)) {
      this.transcriptBuffers.set(roomName, []);
    }
    const buffer = this.transcriptBuffers.get(roomName)!;
    buffer.push({ text: transcript, speakerId });

    // Only process if we have enough context (e.g., 5 sentences)
    if (buffer.length < 5) {
      return;
    }

    // Create context string from buffer
    const contextTranscript = buffer
      .map((t) => `${t.speakerId}: ${t.text}`)
      .join("\n");

    // Clear buffer (or implement sliding window if preferred, but batching for now)
    this.transcriptBuffers.set(roomName, []);

    logger.info(
      { roomName, contextTranscript },
      "Agent processing buffered transcript"
    );

    try {
      const result = await agentGraph.invoke({
        transcript: contextTranscript,
        roomName,
        caseId,
        matchedQuestions: [],
        generatedFollowUp: null,
        conversationHistory: [], // TODO: Maintain history
      });

      // Handle Matched Questions
      if (result.matchedQuestions && result.matchedQuestions.length > 0) {
        for (const match of result.matchedQuestions) {
          // Mark as potentially asked or log it
          // For now, let's just log. To mark as asked, we'd need a status field in questions table
          logger.info(
            { questionId: match.questionId },
            "Agent identified question match"
          );
        }
      }

      // Handle Generated Follow-up
      if (result.generatedFollowUp) {
        const followUp = result.generatedFollowUp;

        // Extract UUID from caseId if it contains a prefix
        // const cleanCaseId = caseId.replace(/^(session_|lawyer_)/, "");

        // Check if case exists
        const caseExists = await this.db
          .select()
          .from(schema.cases)
          .where(eq(schema.cases.id, caseId))
          .limit(1);

        
        if (caseExists.length === 0) {
            logger.warn(
              { caseId: caseId },
              "Case not found in DB, skipping follow-up save"
            );
            return;
          }

        // Save to DB
        await this.db.insert(schema.questions).values({
          caseId: caseId, // UUID
          text: followUp.text,
          rationale: followUp.rationale,
          priority: 1, // High priority for live follow-ups
          authorId: "AI_AGENT_LIVE",
          createdAt: new Date(),
          updatedAt: new Date(),
        });

        logger.info({ followUp }, "Saved follow-up question to DB");
      }
    } catch (error) {
      logger.error({ error }, "Error in LiveAgentService.onTranscript");
    }
  }
}
