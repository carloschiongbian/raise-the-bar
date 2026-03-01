import { Injectable, Logger } from '@nestjs/common';
import { createHash } from 'crypto';
import { TasksService } from '../tasks/tasks.service';
import { InterpreterService } from '../interpreter/interpreter.service';
import { InterpreterResponse, TaskAction } from '../interpreter/interpreter.types';
import { Task } from '../tasks/task.entity';

export interface ChatResult {
  interpreterResponse: InterpreterResponse;
  appliedResults: AppliedAction[];
  cached: boolean;
}

export interface AppliedAction {
  action: TaskAction;
  success: boolean;
  task?: Task;
  error?: string;
}

export interface ChatLogEntry {
  message: string;
  timestamp: string;
  result: ChatResult;
}

@Injectable()
export class ChatService {
  private readonly logger = new Logger(ChatService.name);

  /** hash → cached result for idempotency */
  private readonly hashCache = new Map<string, ChatResult>();

  /** Ordered chat history for the UI */
  private readonly history: ChatLogEntry[] = [];

  constructor(
    private readonly tasks: TasksService,
    private readonly interpreter: InterpreterService,
  ) { }

  async processMessage(message: string): Promise<ChatResult> {
    const hash = this.hash(message);

    const cached = this.hashCache.get(hash);
    if (cached) {
      this.logger.log(`Idempotent hit for hash ${hash.slice(0, 8)}…`);
      return { ...cached, cached: true };
    }

    const snapshot = this.tasks.snapshot();
    const interpreterResponse = await this.interpreter.interpret(
      snapshot,
      message,
    );

    const appliedResults = this.applyActions(interpreterResponse.actions);

    const result: ChatResult = {
      interpreterResponse,
      appliedResults,
      cached: false,
    };

    this.hashCache.set(hash, result);
    this.history.push({
      message,
      timestamp: new Date().toISOString(),
      result,
    });

    return result;
  }

  getHistory(): ChatLogEntry[] {
    return this.history;
  }

  private applyActions(actions: TaskAction[]): AppliedAction[] {
    return actions.map((action) => {
      try {
        switch (action.type) {
          case 'create_task': {
            if (!action.title) {
              return { action, success: false, error: 'Missing title' };
            }
            const task = this.tasks.create(action.title);
            return { action, success: true, task };
          }
          case 'complete_task': {
            if (!action.targetTaskId) {
              return { action, success: false, error: 'Missing targetTaskId' };
            }
            const task = this.tasks.complete(action.targetTaskId);
            if (!task) {
              return {
                action,
                success: false,
                error: `Task ${action.targetTaskId} not found`,
              };
            }
            return { action, success: true, task };
          }
          case 'attach_detail': {
            if (!action.targetTaskId || !action.detail) {
              return {
                action,
                success: false,
                error: 'Missing targetTaskId or detail',
              };
            }
            const detail = this.tasks.attachDetail(
              action.targetTaskId,
              action.detail,
            );
            if (!detail) {
              return {
                action,
                success: false,
                error: `Task ${action.targetTaskId} not found`,
              };
            }
            const task = this.tasks.getById(action.targetTaskId);
            return { action, success: true, task };
          }
          default:
            return { action, success: false, error: 'Unknown action type' };
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        return { action, success: false, error: msg };
      }
    });
  }

  private hash(message: string): string {
    return createHash('sha256').update(message.trim()).digest('hex');
  }
}
