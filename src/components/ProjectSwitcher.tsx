import { selectProject, useProjects } from "../spec/project";
import { DsSelect } from "./DsSelect";

/**
 * Switch between projects: the screens folders listed in ./projects.json, plus the canvas's own
 * test screens. Hidden when there is only one.
 */
export function ProjectSwitcher() {
  const info = useProjects();
  if (!info || info.projects.length <= 1) return null;
  return (
    <DsSelect
      label="Project"
      minWidth={200}
      items={info.projects.map((p) => ({ label: p.name, value: p.id }))}
      value={info.current}
      onValueChange={(id) => id !== info.current && selectProject(id)}
    />
  );
}
