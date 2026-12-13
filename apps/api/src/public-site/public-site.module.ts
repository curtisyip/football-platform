import { Module } from "@nestjs/common";
import { PUBLIC_BASE_URL } from "./public-site.constants.js";
import { PublicSiteController } from "./public-site.controller.js";
import { PublicSiteService } from "./public-site.service.js";

@Module({
  controllers: [PublicSiteController],
  providers: [
    {
      provide: PUBLIC_BASE_URL,
      useFactory: (): string =>
        process.env.PUBLIC_BASE_URL ?? `http://localhost:${process.env.PORT ?? 3000}`,
    },
    PublicSiteService,
  ],
})
export class PublicSiteModule {}
