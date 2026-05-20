import { IsString, IsOptional, MaxLength, IsEnum, IsInt, Min, IsArray, IsDateString } from 'class-validator';
import { TaskStatus, EnergyLevel, Priority } from './create-task.dto';

export class UpdateTaskDto {
  @IsOptional()
  @IsString()
  @MaxLength(200)
  title?: string;

  @IsOptional()
  @IsString()
  notes?: string;

  @IsOptional()
  @IsEnum(TaskStatus)
  status?: TaskStatus;

  @IsOptional()
  @IsString()
  project_id?: string;

  @IsOptional()
  @IsString()
  context?: string;

  @IsOptional()
  @IsEnum(EnergyLevel)
  energy?: EnergyLevel;

  @IsOptional()
  @IsInt()
  @Min(1)
  time_estimate_minutes?: number;

  @IsOptional()
  @IsString()
  due_at?: string;

  @IsOptional()
  @IsString()
  defer_until?: string;

  @IsOptional()
  @IsString()
  waiting_on?: string;

  @IsOptional()
  @IsEnum(Priority)
  priority?: Priority;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  tags?: string[];

  @IsOptional()
  @IsString()
  parent_task_id?: string;
}
