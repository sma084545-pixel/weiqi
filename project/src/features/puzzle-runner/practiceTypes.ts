/** Each pair of letters is one original SGF point, column first. -- is a pass. */
export interface PracticeRecord {
  id: string;
  black: string;
  white: string;
  topic: string;
  title: string;
  tags: string[];
  target?: string;
  lines?: string[];
  wrong?: string[];
  points?: string;
  hint?: string;
}
