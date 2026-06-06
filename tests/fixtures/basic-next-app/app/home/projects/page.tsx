import { ProjectList } from './_components/project-list';
import { loadProjectsPageData } from './_lib/server/projects-page.loader';

export default async function ProjectsPage() {
  const projects = await loadProjectsPageData();

  return (
    <main data-test="projects-page">
      <section data-test="projects-summary-section">
        <h1>Projects</h1>
      </section>
      <ProjectList projects={projects} />
    </main>
  );
}
