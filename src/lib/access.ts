export type Identity = { id: string; email: string };
export type School = { id: string; name: string };
export type Election = {
  id: string;
  title: string;
  phase: 'draft' | 'open' | 'closed' | 'archived';
  finished: boolean;
  archivedAt?: string;
  year: number;
};
export type Attendance = { id: string; election_id: string; name: string; present: boolean };
