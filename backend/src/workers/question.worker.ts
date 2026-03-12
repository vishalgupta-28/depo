import { Queue, Worker, Job } from 'bullmq';
import { logger } from '../utils/logger.js';
import { QueueManager } from '../queue/QueueManager.js';
import { QuestionService } from '../services/question.service.js';

export async function createQuestionWorker(queueManager: QueueManager, questionQueue: Queue, questionService: QuestionService) {
  try {
    queueManager.createWorker(questionQueue.name,
      (job: Job) => generateQuestionsProcessor(job, questionService),
      5
    );
    logger.info('Question worker created successfully');
  } catch (error) {
    logger.error({ error }, 'Failed to create question worker');
    throw error;
  }
}

async function generateQuestionsProcessor(job: Job, questionService: QuestionService) {
  const { caseId, documentId } = job.data;

  logger.info({ jobId: job.id, caseId, documentId }, 'Starting question generation job');

  try {
    // Generate questions for the case
    // We can pass a topic if we want, or let it be general. 
    // For now, let's keep it general or maybe derive topic from document?
    // Let's stick to general case questions as per current pipeline design.

    const questions = await questionService.generateQuestions(caseId);

    logger.info({
      jobId: job.id,
      caseId,
      questionCount: questions.length,
      success: true
    }, 'Question generation completed successfully');

    return questions;

  } catch (error: any) {
    logger.error({
      jobId: job.id,
      caseId,
      error: error instanceof Error ? error.message : String(error),
      stack: error instanceof Error ? error.stack : undefined
    },
      'Question generation failed'
    );
    throw error;
  }
}