export type HelpPage = 'help' | 'shortcuts' | 'report' | 'about';
export type ReportCategory = 'bug' | 'feedback' | 'account';
export interface ReportDiagnostics {
  platform: string;
  viewport: string;
}
export interface SupportReport {
  id: string;
  category: ReportCategory;
  title: string;
  details: string;
  diagnostics?: ReportDiagnostics | null;
  status: string;
  createdAt: number;
}
export interface SupportInput {
  requestId: string;
  category: ReportCategory;
  title: string;
  details: string;
  diagnostics?: ReportDiagnostics;
}
