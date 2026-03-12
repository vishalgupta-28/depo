export interface DocumentMetadata {
  filename: string;
  contentType: string;
  sizeBytes: number;
  pages?: number;
  title?: string;
  author?: string;
  createdDate?: Date;
}

export enum DocumentType {
  PDF = 'pdf',
  IMAGE = 'image',
  DOCX = 'docx',
  TXT = 'txt',
  UNKNOWN = 'unknown',
}

export interface LlamaParseResponse {
  text: string;
  pages?: number;
  metadata?: {
    filename?: string;
    pageCount?: number;
    [key: string]: any;
  };
}

export interface ParsedPage {
  text: string;
  pageNumber: number;
}

export interface ParsedDocument {
  content: string;
  pages: ParsedPage[];
  metadata: DocumentMetadata;
  parsedData: LlamaParseResponse;
}

export interface ChunkMetadata {
  pageNumber?: number;
  startOffset: number;
  endOffset: number;
  chunkIndex: number;
  totalChunks?: number;
  hasPageBreak?: boolean;
  sectionHeader?: string;
  chunkTitle?: string;
  topics?: string[];
}

export interface Chunk {
  text: string;
  metadata: ChunkMetadata;
}

export interface ChunkingConfig {
  chunkSize: number;
  chunkOverlap: number;
  preserveParagraphs: boolean;
  minChunkSize?: number;
}

export interface EmbeddingMetadata {
  documentId: string;
  chunkId: string;
  chunkIndex: number;
  pageNumber?: number;
  text: string;
  caseId: string;
  filename?: string;
  sectionHeader?: string;
  chunkTitle?: string;
  topics?: string[];
  [key: string]: any; // Index signature for Pinecone compatibility
}

export interface PineconeVector {
  id: string;
  values: number[];
  metadata: EmbeddingMetadata;
}

export interface EmbeddingResult {
  chunkId: string;
  vectorId: string;
  dimension: number;
  success: boolean;
}