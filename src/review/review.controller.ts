import { Controller, Get } from '@nestjs/common';
import { ReviewService } from './review.service';

@Controller('api/v1/reviews')
export class ReviewController {
  constructor(private readonly review: ReviewService) {}

  @Get('weekly')
  weekly() {
    return this.review.weekly();
  }
}
