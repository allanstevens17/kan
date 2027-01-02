import { Module } from "@nestjs/common";

import {
  PagePlaceController,
  PagesAreaController,
} from "./pages-area.controller.js";
import { PagesAreaService } from "./pages-area.service.js";

@Module({
  controllers: [PagesAreaController, PagePlaceController],
  providers: [PagesAreaService],
  exports: [PagesAreaService],
})
export class PagesAreaModule {}
