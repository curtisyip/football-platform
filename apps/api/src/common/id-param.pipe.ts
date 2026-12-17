import { NotFoundException, type PipeTransform } from "@nestjs/common";
import { idSchema } from "@football/schemas";

/**
 * Route ids: anything that is not a UUID is simply "not found", like an id that
 * belongs to someone else (A3; decision 0004 §5).
 */
export class IdParamPipe implements PipeTransform<string, string> {
  transform(value: string): string {
    if (!idSchema.safeParse(value).success) throw new NotFoundException();
    return value;
  }
}
