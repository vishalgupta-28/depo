import { Redis } from 'ioredis';
import { Config } from '../config/config.js';
import { logger } from '../utils/logger.js';

export class RedisService {
    private static instance: RedisService;
    private client: Redis;

    private constructor() {
        if (Config.redisUrl) {
            this.client = new Redis(Config.redisUrl, { maxRetriesPerRequest: null });
        } else {
            this.client = new Redis({
                host: Config.redisHost,
                port: Config.redisPort,
                username: Config.redisUsername,
                password: Config.redisPassword,
                tls: {}, // Enable TLS for secure connection (required for port 25061)
                maxRetriesPerRequest: null
            });
        }
        this.client.on('error', (err) => logger.error({ err }, 'Redis Error'));
        this.client.on('connect', () => logger.info('Redis connected'));
    }

    public static getInstance(): RedisService {
        if (!RedisService.instance) {
            RedisService.instance = new RedisService();
            logger.info('Connected to Redis successfully');
        }
        return RedisService.instance;
    }

    public getClient(): Redis {
        return this.client;
    }

    public async addToStream(stream: string, ...args: any[]) {
        try {
            return await this.client.xadd(stream, '*', ...args);
        } catch (error) {
            logger.error({ error }, 'Failed to add to stream');
            throw error;
        }
    }
}