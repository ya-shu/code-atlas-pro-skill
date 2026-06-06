'use server';

export async function createProjectAction(input: { name: string }) {
  return {
    id: 'project-1',
    name: input.name,
  };
}
