import 'server-only';

const supabase = {
  from(table: string) {
    return {
      select() {
        return [{ id: 'project-1', name: table }];
      },
    };
  },
};

export function createProjectsRepository() {
  return {
    listProjects() {
      return supabase.from('projects').select();
    },
  };
}
