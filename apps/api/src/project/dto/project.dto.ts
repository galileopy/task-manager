import { IsString, IsNotEmpty, MaxLength, IsOptional, IsEnum, IsInt, Min } from 'class-validator';

export enum ProjectStatus {
  ACTIVE = 'active',
  ON_HOLD = 'on_hold',
  COMPLETED = 'completed',
  DROPPED = 'dropped',
}

export class CreateProjectDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  name: string;

  @IsOptional()
  @IsString()
  outcome?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  review_cadence_days?: number;
}

export class UpdateProjectDto {
  @IsOptional()
  @IsString()
  @MaxLength(200)
  name?: string;

  @IsOptional()
  @IsString()
  outcome?: string;

  @IsOptional()
  @IsEnum(ProjectStatus)
  status?: ProjectStatus;

  @IsOptional()
  @IsInt()
  @Min(1)
  review_cadence_days?: number;

  @IsOptional()
  @IsString()
  last_reviewed_at?: string;
}
