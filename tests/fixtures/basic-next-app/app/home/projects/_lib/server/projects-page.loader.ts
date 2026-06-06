import 'server-only';

import { createProjectsRepository } from './projects.repository';

export async function loadProjectsPageData() {
  const repository = createProjectsRepository();

  return repository.listProjects();
}
