'use client';

type Project = {
  id: string;
  name: string;
};

export function ProjectList({ projects }: { projects: Project[] }) {
  return (
    <section data-test="project-list-section">
      <div data-test="project-toolbar">
        <button data-test="create-project-button" type="button">
          Create Project
        </button>
      </div>
      <table data-test="projects-table">
        <tbody>
          {projects.map((project) => (
            <tr key={project.id} data-test="project-row">
              <td>{project.name}</td>
              <td>
                <button data-testid="delete-project-button" type="button">
                  Delete
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
