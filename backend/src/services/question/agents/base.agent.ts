export interface AgentResult<T> {
    success: boolean;
    data?: T;
    error?: string;
    metadata?: Record<string, any>;
}

export abstract class BaseAgent<TInput, TOutput> {
    abstract name: string;

    abstract run(input: TInput): Promise<AgentResult<TOutput>>;

    protected handleError(error: unknown): AgentResult<TOutput> {
        const errorMessage = error instanceof Error ? error.message : 'Unknown error occurred';
        return {
            success: false,
            error: errorMessage,
        };
    }
}
