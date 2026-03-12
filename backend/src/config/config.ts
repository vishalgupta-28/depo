import * as dotenv from 'dotenv';
dotenv.config();

export const Config = {
    port: process.env.PORT || 3000,
    databaseUrl: process.env.DATABASE_URL || 'mongodb://localhost:27017/mydb',
    redisUrl: process.env.REDIS_URL || 'redis://localhost:6379',
    jwtSecret: process.env.JWT_SECRET || 'your_jwt_secret_key',
    ingestQueueName: process.env.INGEST_QUEUE_NAME || 'ingestQueue',
    questionQueueName: process.env.QUESTION_QUEUE_NAME || 'questionQueue',
    awsRegion: process.env.AWS_REGION || 'us-east-1',
    awsAccessKeyId: process.env.AWS_ACCESS_KEY_ID || 'your_access_key_id',
    awsSecretAccessKey: process.env.AWS_SECRET_ACCESS_KEY || 'your_secret_access_key',
    R2Endpoint: process.env.R2_ENDPOINT || 'https://s3.amazonaws.com',
    R2Bucket: process.env.R2_BUCKET || 'your_bucket_name',

    // Pinecone Configuration
    pineconeApiKey: process.env.PINECONE_API_KEY || '',
    pineconeEnvironment: process.env.PINECONE_ENVIRONMENT || 'us-east-1-aws',
    pineconeIndexName: process.env.PINECONE_INDEX_NAME || 'document-embeddings',

    // Google AI Configuration
    googleApiKey: process.env.GOOGLE_API_KEY || '',
    embeddingModel: process.env.EMBEDDING_MODEL || 'text-embedding-004',
    embeddingDimension: parseInt(process.env.EMBEDDING_DIMENSION || '3072', 10),

    // LlamaParse Configuration
    llamaCloudApiKey: process.env.LLAMA_CLOUD_API_KEY || '',

    // Digital Ocean Spaces Configuration
    doAccessKey: process.env.DO_ACCESS_KEY,
    doSecretKey: process.env.DO_SECRET_KEY,
    doEndpoint: process.env.DO_ENDPOINT,
    doBucketName: process.env.DO_BUCKET_NAME || '',
    doRegion: process.env.DO_REGION || 'auto',

    // Cohere Configuration
    cohereApiKey: process.env.COHERE_API_KEY || '',

    // Question Generation
    questionCount: parseInt(process.env.QUESTION_COUNT || '30', 10),
}