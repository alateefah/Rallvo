import { IsNotEmpty, IsString, ValidateIf } from 'class-validator';

export class SetCoOrganizerDto {
  /** The approved member to make co-organizer, or null to clear the role. */
  @ValidateIf((o: SetCoOrganizerDto) => o.memberId !== null)
  @IsString()
  @IsNotEmpty()
  memberId!: string | null;
}
