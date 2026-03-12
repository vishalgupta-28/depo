import * as dotenv from "dotenv";
dotenv.config();

export const Config = {
  port: process.env.PORT || 3000,

  deepgramApiKey: process.env.DEEPGRAM_API_KEY,

  livekitApiKey: process.env.LIVEKIT_API_KEY as string,
  livekitSecret: process.env.LIVEKIT_SECRET as string,
  livekitUrl: process.env.LIVEKIT_URL as string,

  websocketServerUrl: process.env.WEBSOCKET_SERVER_URL as string,

  databaseUrl: process.env.DATABASE_URL || "postgresql://localhost:5432/mydb",

  redisUrl: process.env.REDIS_URL,
  redisHost: process.env.REDIS_HOST,
  redisPort: parseInt(process.env.REDIS_PORT || "6379", 10),
  redisUsername: process.env.REDIS_USERNAME,
  redisPassword: process.env.REDIS_PASSWORD,

  // Pinecone
  pineconeApiKey: process.env.PINECONE_API_KEY,
  pineconeEnvironment: process.env.PINECONE_ENVIRONMENT,
  pineconeIndexName: process.env.PINECONE_INDEX_NAME,

  get pineconeIndex() {
    return this.pineconeIndexName;
  },

  // Google AI
  googleApiKey: process.env.GOOGLE_API_KEY,
  embeddingModel: process.env.EMBEDDING_MODEL || "text-embedding-004",
  geminiModel: process.env.GEMINI_MODEL || "gemini-2.5-flash",

  cohereApiKey: process.env.COHERE_API_KEY,

  upstashVectorRestUrl: process.env.UPSTASH_VECTOR_REST_URL,
  upstashVectorRestToken: process.env.UPSTASH_VECTOR_REST_TOKEN,

  // Groq
  groqApiKey: process.env.GROQ_API_KEY,

  // Speechmatics
  speechmaticsApiKey: process.env.SPEECHMATICS_API_KEY,
};