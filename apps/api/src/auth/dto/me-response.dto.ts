export interface OrganizerSummary {
  id: string;
  name: string;
  email: string;
}

export interface MeResponse {
  organizer: OrganizerSummary;
}
