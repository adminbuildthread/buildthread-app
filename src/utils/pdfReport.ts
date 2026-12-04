import { createReportPdf } from '@/lib/create-report-pdf';
import { loadJob } from '@/lib/load-job';
import { loadReportSettings } from '@/lib/report-settings-store';

export type ExportableProject = {
  id: string;
  name?: string;
};

/** Opens a share sheet for the job report using the last saved options. */
export async function exportProjectReport(project: ExportableProject): Promise<void> {
  const [job, settings] = await Promise.all([loadJob(project.id, project.name), loadReportSettings(project.id)]);
  await createReportPdf({ job, settings, mode: 'share' });
}
