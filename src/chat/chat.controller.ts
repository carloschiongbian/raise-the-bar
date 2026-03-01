import {
  Body,
  Controller,
  Get,
  HttpException,
  HttpStatus,
  Post,
} from '@nestjs/common';
import { ChatService, ChatResult } from './chat.service';
import { SendMessageDto } from './chat.dto';

@Controller('api/chat')
export class ChatController {
  constructor(private readonly chatService: ChatService) { }

  @Post()
  async send(@Body() dto: SendMessageDto): Promise<ChatResult> {
    try {
      return await this.chatService.processMessage(dto.message);
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'Interpreter failed';

      const is429 =
        message.includes('429') ||
        message.includes('Too Many Requests') ||
        message.includes('quota');

      throw new HttpException(
        {
          error: is429
            ? 'Rate limit exceeded. The Gemini free tier is temporarily throttled. Wait a moment and try again.'
            : message,
        },
        is429 ? HttpStatus.TOO_MANY_REQUESTS : HttpStatus.BAD_GATEWAY,
      );
    }
  }

  @Get('history')
  getHistory() {
    return this.chatService.getHistory();
  }
}
