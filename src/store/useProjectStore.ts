import { create } from 'zustand';

export interface Project {
  id: string;
  name: string;
  path: string;
}

interface ProjectState {
  projects: Project[];
  selectedProjectId: string | null;
  addProject: (path: string) => void;
  removeProject: (id: string) => void;
  selectProject: (id: string) => void;
  loadProjects: () => void;
}

function generateId(): string {
  return Math.random().toString(36).substring(2, 9) + Date.now().toString(36);
}

function extractProjectName(path: string): string {
  const parts = path.split('/');
  return parts[parts.length - 1] || path;
}

export const useProjectStore = create<ProjectState>((set, get) => ({
  projects: [],
  selectedProjectId: null,

  addProject: (path: string) => {
    const { projects } = get();
    // 检查是否已存在
    const exists = projects.some((p) => p.path === path);
    if (exists) return;

    const newProject: Project = {
      id: generateId(),
      name: extractProjectName(path),
      path,
    };

    const updatedProjects = [...projects, newProject];
    set({ projects: updatedProjects });

    // 保存到 localStorage
    localStorage.setItem('projects', JSON.stringify(updatedProjects));

    // 自动选中新添加的项目
    set({ selectedProjectId: newProject.id });
  },

  removeProject: (id: string) => {
    const { projects, selectedProjectId } = get();
    const updatedProjects = projects.filter((p) => p.id !== id);
    set({ projects: updatedProjects });

    // 保存到 localStorage
    localStorage.setItem('projects', JSON.stringify(updatedProjects));

    // 如果删除的是当前选中的项目，清空选中状态
    if (selectedProjectId === id) {
      set({ selectedProjectId: updatedProjects.length > 0 ? updatedProjects[0].id : null });
    }
  },

  selectProject: (id: string) => {
    set({ selectedProjectId: id });
  },

  loadProjects: () => {
    try {
      const saved = localStorage.getItem('projects');
      if (saved) {
        const projects = JSON.parse(saved) as Project[];
        set({
          projects,
          selectedProjectId: projects.length > 0 ? projects[0].id : null,
        });
      }
    } catch (err) {
      console.error('Failed to load projects:', err);
    }
  },
}));
