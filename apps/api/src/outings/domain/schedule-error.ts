export type ScheduleErrorCode =
  | 'invalid_time_zone'
  | 'invalid_local_time'
  | 'nonexistent_local_time'
  | 'end_not_after_start'
  | 'too_long'
  | 'start_too_soon';

export class ScheduleError extends Error {
  constructor(
    readonly code: ScheduleErrorCode,
    readonly field?: 'start' | 'end',
  ) {
    super(code);
    this.name = 'ScheduleError';
  }
}
