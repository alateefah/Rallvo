export type DemoStatus = 'confirmed' | 'sighting' | 'unknown';

export interface ActivityUpdate {
  id: string;
  message: string;
  timestamp: string;
  kind: 'request' | 'response' | 'sighting' | 'confirmation';
}
