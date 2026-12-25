import { IsString } from 'class-validator';

export class JoinDto {
  @IsString()
  token!: string;

  /** Rules (trim, 1-40 code points) are applied by parseGroupName in the service. */
  @IsString()
  displayName!: string;
}
