import { Module } from '@nestjs/common';
import { ChatService } from './chat.service';
import { ChatController } from './chat.controller';
import { TasksModule } from '../tasks/tasks.module';
import { InterpreterModule } from '../interpreter/interpreter.module';

@Module({
  imports: [TasksModule, InterpreterModule],
  providers: [ChatService],
  controllers: [ChatController],
})
export class ChatModule { }
