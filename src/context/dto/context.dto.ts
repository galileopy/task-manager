import { IsString, IsNotEmpty, MaxLength, IsOptional, IsInt, IsBoolean } from 'class-validator';

export class CreateContextDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  label: string;

  @IsOptional()
  @IsInt()
  sort_order?: number;
}

export class UpdateContextDto {
  @IsOptional()
  @IsString()
  @MaxLength(50)
  label?: string;

  @IsOptional()
  @IsInt()
  sort_order?: number;

  @IsOptional()
  @IsBoolean()
  archived?: boolean;
}
