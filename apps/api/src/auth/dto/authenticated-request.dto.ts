import type { Request } from 'express';
import type { OrganizerSummary } from './me-response.dto';

export type AuthenticatedRequest = Request & { organizer: OrganizerSummary };
