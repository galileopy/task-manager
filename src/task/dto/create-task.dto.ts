import { IsString, IsNotEmpty, MaxLength, IsOptional, IsEnum, IsInt, Min, IsArray } from 'class-validator';

export enum TaskStatus {
  INBOX = 'inbox',
  NEXT = 'next',
  WAITING = 'waiting',
  SOMEDAY = 'someday',
  DONE = 'done',
  DROPPED = 'dropped',
}

export enum EnergyLevel {
  LOW = 'low',
  MEDIUM = 'medium',
  HIGH = 'high',
}

export enum Priority {
  LOW = 'low',
  NORMAL = 'normal',
  HIGH = 'high',
}

export class CreateTaskDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  title: string;

  @IsOptional()
  @IsString()
  notes?: string;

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
  waiting_on?: string;

  @IsOptional()
  @IsEnum(Priority)
  priority?: Priority;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  tags?: string[];
}
