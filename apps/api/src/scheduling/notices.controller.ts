import { Body, Controller, Get, HttpCode, Param, Post } from "@nestjs/common";
import {
  noticeInputSchema,
  type CurrentUser,
  type Notice,
  type NoticeInput,
} from "@football/schemas";
import { SignedInUser } from "../auth/request-user.js";
import { IdParamPipe } from "../common/id-param.pipe.js";
import { ZodValidationPipe } from "../common/zod-validation.pipe.js";
import { NoticesService } from "./notices.service.js";

/** Notices on the public site (I2, I3; decision 0015). Organiser only. */
@Controller("tournaments/:tournamentId/notices")
export class NoticesController {
  constructor(private readonly notices: NoticesService) {}

  @Get()
  list(
    @SignedInUser() user: CurrentUser,
    @Param("tournamentId", IdParamPipe) tournamentId: string,
  ): Promise<Notice[]> {
    return this.notices.list(user, tournamentId);
  }

  @Post()
  create(
    @SignedInUser() user: CurrentUser,
    @Param("tournamentId", IdParamPipe) tournamentId: string,
    @Body(new ZodValidationPipe(noticeInputSchema)) input: NoticeInput,
  ): Promise<Notice[]> {
    return this.notices.create(user, tournamentId, input);
  }

  @Post(":noticeId/clear")
  @HttpCode(200)
  clear(
    @SignedInUser() user: CurrentUser,
    @Param("tournamentId", IdParamPipe) tournamentId: string,
    @Param("noticeId", IdParamPipe) noticeId: string,
  ): Promise<Notice[]> {
    return this.notices.clear(user, tournamentId, noticeId);
  }
}
