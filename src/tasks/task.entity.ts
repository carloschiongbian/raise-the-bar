export interface TaskDetail {
  id: string;
  content: string;
  createdAt: string;
}

export interface Task {
  id: string;
  title: string;
  completed: boolean;
  details: TaskDetail[];
  createdAt: string;
  completedAt: string | null;
}
