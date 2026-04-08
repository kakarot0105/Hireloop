export interface Application {
  id: string;
  user_id: string;
  company: string | null;
  role: string | null;
  score: string | null;
  status: string;
  job_description: string | null;
  evaluation_report: string | null;
  cv_content: string | null;
  created_at: string;
}
