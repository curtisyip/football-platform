import { Global, Module } from "@nestjs/common";
import { DATABASE_URL } from "./database.constants.js";
import { PrismaService } from "./prisma.service.js";

@Global()
@Module({
  providers: [
    {
      provide: DATABASE_URL,
      useFactory: (): string => {
        const url = process.env.DATABASE_URL;
        if (!url) throw new Error("DATABASE_URL is not set. Copy apps/api/.env.example to .env.");
        return url;
      },
    },
    PrismaService,
  ],
  exports: [PrismaService],
})
export class DatabaseModule {}
