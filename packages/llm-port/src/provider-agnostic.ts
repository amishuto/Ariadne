export type LlmTask = 'summary' | 'structure' | 'stance' | 'explanation';

export type LlmInput = {
  text: string;
  context?: Record<string, unknown>;
};

export type LlmOptions = {
  temperature?: number;
  maxTokens?: number;
};

export interface LlmPort {
  infer(task: LlmTask, input: LlmInput, options?: LlmOptions): Promise<string>;
}

export class NoopLlmPort implements LlmPort {
  async infer(task: LlmTask): Promise<string> {
    return `LLM is disabled for task: ${task}`;
  }
}
