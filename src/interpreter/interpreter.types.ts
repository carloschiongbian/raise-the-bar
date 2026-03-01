export type ActionType = 'create_task' | 'complete_task' | 'attach_detail';

export interface TaskAction {
  type: ActionType;
  targetTaskId: string | null;
  title: string | null;
  detail: string | null;
}

export interface InterpreterResponse {
  actions: TaskAction[];
  clarification: string | null;
}

export interface TaskSnapshot {
  id: string;
  title: string;
  completed: boolean;
}
