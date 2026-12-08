export type SearchProject = {
  id: string;
  name: string;
  clientName?: string;
  siteName?: string;
  address?: string;
  jobReference?: string;
};

export type SearchLocation = {
  id: string;
  projectId: string;
  name: string;
  itemCode: string;
  product: string;
  batch: string;
  archived: boolean;
};

export type SearchHit = {
  kind: 'project' | 'location';
  projectId: string;
  locationId?: string;
  title: string;
  detail: string;
  archived?: boolean;
};

function matches(haystack: string, terms: string[]): boolean {
  const text = haystack.toLowerCase();
  return terms.every((term) => text.includes(term));
}

export function searchJobs(query: string, projects: SearchProject[], locations: SearchLocation[], projectId?: string): SearchHit[] {
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (terms.length === 0) {
    return [];
  }
  const scopedProjects = projectId ? projects.filter((project) => project.id === projectId) : projects;
  const projectById = new Map(scopedProjects.map((project) => [project.id, project]));
  const hits: SearchHit[] = [];
  if (!projectId) {
    scopedProjects.forEach((project) => {
      const haystack = [project.name, project.clientName, project.siteName, project.address, project.jobReference].filter(Boolean).join(' ');
      if (!matches(haystack, terms)) {
        return;
      }
      hits.push({
        kind: 'project',
        projectId: project.id,
        title: project.name,
        detail: project.address || project.jobReference || 'Project',
      });
    });
  }
  locations
    .filter((location) => projectById.has(location.projectId))
    .forEach((location) => {
      const project = projectById.get(location.projectId);
      const haystack = [location.name, location.itemCode, location.product, location.batch].filter(Boolean).join(' ');
      if (!matches(haystack, terms)) {
        return;
      }
      hits.push({
        kind: 'location',
        projectId: location.projectId,
        locationId: location.id,
        title: location.name,
        detail: [project?.name, location.itemCode ? `Ref ${location.itemCode}` : '', location.archived ? 'Archived' : '']
          .filter(Boolean)
          .join(' · '),
        archived: location.archived,
      });
    });
  return hits;
}
