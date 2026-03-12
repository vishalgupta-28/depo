import { Processor, Queue, QueueEvents, Worker, type ConnectionOptions } from "bullmq";
import type { Redis } from "ioredis";
import { logger } from "../utils/logger.js";

export class QueueManager {
  private redisClient: Redis;

  constructor(redisClient: Redis) {
    this.redisClient = redisClient;
  }

  createQueue(name: string) {
    try {
        const queue = new Queue(name, { connection: this.redisClient as unknown as ConnectionOptions });
        logger.info(`Queue ${name} created successfully`);
        return queue;
    } catch (error) {
      logger.error({ error }, `Failed to create queue ${name}`);
      throw error;      
    }
  }

  createWorker<T>(name: string, processor: Processor<T>, concurrency: number = 1): Worker {
    const worker = new Worker<T>(name, processor, {
      concurrency,
      connection: this.redisClient as unknown as ConnectionOptions,
    });

    worker.on("failed", (job, err) => {
      logger.error({ jobId: job?.id, err }, `${name} worker job failed`);
    });

    worker.on("completed", (job) => {
        logger.info({ jobId: job?.id }, `${name} worker job completed`);
    });

    worker.on('error', (err) => logger.error({ err }, `${name} worker error`));

    return worker;
  }

  createEvents(name: string): QueueEvents {
    const events = new QueueEvents(name, { connection: this.redisClient as unknown as ConnectionOptions });

    events.on('error', (err) => logger.error({ err }, `${name} queue event error`));
    
    return events;
  }
}
