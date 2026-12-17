import { createParamDecorator, type ExecutionContext } from "@nestjs/common";
import type { CurrentUser } from "@football/schemas";
import type { Request } from "express";

/** A request after SessionGuard has run: `user` is set on every non-public route. */
export type RequestWithUser = Request & { user?: CurrentUser };

/** The signed-in user. Only for routes behind SessionGuard (all routes not marked @Public). */
export const SignedInUser = createParamDecorator((_data: unknown, ctx: ExecutionContext) => {
  const user = ctx.switchToHttp().getRequest<RequestWithUser>().user;
  if (!user) throw new Error("SignedInUser used on a route without a session.");
  return user;
});
