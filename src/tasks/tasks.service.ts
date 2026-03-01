import { Injectable } from '@nestjs/common';
import { v4 as uuid } from 'uuid';
import { Task, TaskDetail } from './task.entity';

@Injectable()
export class TasksService {
  private readonly tasks = new Map<string, Task>();

  getAll(): Task[] {
    return [...this.tasks.values()].sort(
      (a, b) =>
        new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
    );
  }

  getById(id: string): Task | undefined {
    return this.tasks.get(id);
  }

  create(title: string): Task {
    const task: Task = {
      id: uuid(),
      title,
      completed: false,
      details: [],
      createdAt: new Date().toISOString(),
      completedAt: null,
    };
    this.tasks.set(task.id, task);
    return task;
  }

  complete(id: string): Task | undefined {
    const task = this.tasks.get(id);
    if (!task) return undefined;
    task.completed = true;
    task.completedAt = new Date().toISOString();
    return task;
  }

  attachDetail(taskId: string, content: string): TaskDetail | undefined {
    const task = this.tasks.get(taskId);
    if (!task) return undefined;
    const detail: TaskDetail = {
      id: uuid(),
      content,
      createdAt: new Date().toISOString(),
    };
    task.details.push(detail);
    return detail;
  }

  /** Snapshot suitable for sending to the interpreter. */
  snapshot(): { id: string; title: string; completed: boolean }[] {
    return this.getAll().map(({ id, title, completed }) => ({
      id,
      title,
      completed,
    }));
  }
}
