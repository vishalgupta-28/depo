# AgentV1 Workflow Documentation

This document outlines the architecture and flow of the `AgentV1` real-time deposition assistant.

## Overview

The AgentV1 is a LangGraph-based state machine designed to process real-time audio transcripts, detect red flags (contradictions/inconsistencies), and generate relevant follow-up questions based on case context and legal precedents.

## Architecture

### 1. Trigger Mechanism
- **Source**: `DiarizationService` (`src/services/stt/dialization.ts`)
- **Event**: Triggered when a sufficient batch of new transcripts is received (every 2 sentences, maintaining a buffer of the last 5 sentences).
- **Action**: Calls `AgentV1Service.processTranscript()`.

### 2. State Graph (`src/services/Agentv1/graph.ts`)

The workflow follows a Directed Acyclic Graph (DAG) with parallel execution paths to minimize latency.

```mermaid
graph TD
    START --> start[generateQA]
    start -->|is_useful?| generateSearchQueries
    start -->|not useful| END

    generateSearchQueries -->|Parallel| searchQuestions
    generateSearchQueries -->|Parallel| searchDocs

    searchDocs --> redflagAnalyzer
    
    searchQuestions --> generateFollowUp
    redflagAnalyzer --> generateFollowUp

    generateFollowUp --> END
```

### 3. Nodes (`src/services/Agentv1/nodes.ts`)

#### `generateQA`
- **Input**: Raw transcript buffer.
- **Model**: Groq (Llama 3.1 8b).
- **Purpose**: Analyzes the transcript to extract the implicit Question being asked and the Answer given.
- **Output**: `AnalysisResult` (is_useful, question, answer).
- **Logic**: If the transcript is just "um, ah" or procedural noise, `is_useful` is false, and the graph ends early.

#### `generateSearchQueries`
- **Input**: Extracted Question & Answer.
- **Model**: Groq (Llama 3.1 8b).
- **Purpose**: Generates 3 search queries to find relevant legal precedents or similar past questions.
- **Output**: `searchQueries` (string array).

#### `searchQuestions` (Parallel Branch 1)
- **Input**: Search queries.
- **Model**: Gemini (Embedding) + Upstash Vector.
- **Purpose**: Searches the `questions` database for similar pre-planned questions.
- **Logic**: 
    - Embeds queries using Gemini.
    - Queries Upstash Vector store (namespace = `caseId`).
    - **Event**: If a match with score > 0.60 is found, emits `question_asked` event via WebSocket to mark the question as "Asked" in the UI.
    - Calculates `maxQuestionScore` to determine if follow-up generation is necessary.

#### `searchDocs` (Parallel Branch 2)
- **Input**: Search queries.
- **Model**: Gemini (Embedding) + Pinecone + Cohere (Rerank).
- **Purpose**: Searches uploaded case documents for relevant context.
- **Logic**:
    - Embeds queries using Gemini.
    - Queries Pinecone index.
    - Reranks results using Cohere for high precision.

#### `redflagAnalyzer`
- **Input**: Transcript, Analysis Result, Document Search Results.
- **Model**: `RedFlagAgent` (Custom tool-using agent).
- **Purpose**: Detects contradictions, evasiveness, or inconsistencies between the testimony and the case documents.
- **Event**: If a red flag is detected, emits `redflag` event via WebSocket.

#### `generateFollowUp`
- **Input**: Transcript, Context, Similar Questions, Document Context, `maxQuestionScore`.
- **Model**: Gemini (Flash).
- **Purpose**: Generates a strategic follow-up question.
- **Logic**:
    - **Gate**: Checks `maxQuestionScore`. If < 0.8, skips generation to save resources and avoid irrelevant questions.
    - Synthesizes all context to propose a follow-up.
    - **Event**: Emits `follow_up` event via WebSocket.

## Data Structures (`src/services/Agentv1/types.ts`)

### `AgentState`
The shared state passed between nodes:
- `transcript`: Array of `{ speaker, content }`.
- `caseId`: Unique identifier for the case.
- `roomName`: WebSocket room name for broadcasting.
- `analysisResult`: `{ is_useful, question, answer }`.
- `redflag`: Detected red flag details.
- `searchQueries`: Generated search terms.
- `questionSearchResults`: Matches from Upstash.
- `maxQuestionScore`: Highest similarity score found for questions.
- `docSearchResults`: Context from Pinecone.
- `finalFollowUp`: Generated follow-up question.

## External Services & Models (`src/services/Agentv1/models.ts`)

- **Groq**: Fast inference for QA extraction and query generation.
- **Gemini**: High-quality embeddings and complex reasoning (Follow-up generation).
- **Pinecone**: Vector storage for Case Documents.
- **Upstash**: Vector storage for Case Questions (Namespace isolated by `caseId`).
- **Cohere**: Reranking for search relevance.

## WebSocket Events

The agent emits the following events to the frontend (`/ws/transcript`):

1.  **`question_asked`**
    - Trigger: `searchQuestions` finds a match > 0.60.
    - Payload: `{ type: 'question_asked', questionId: string }`

2.  **`redflag`**
    - Trigger: `redflagAnalyzer` detects an issue.
    - Payload: `{ type: 'redflag', data: { detected, reasoning, severity, relevant_docs } }`

3.  **`follow_up`**
    - Trigger: `generateFollowUp` produces a result (only if `maxQuestionScore` > 0.8).
    - Payload: `{ type: 'follow_up', data: { question, answer } }`
