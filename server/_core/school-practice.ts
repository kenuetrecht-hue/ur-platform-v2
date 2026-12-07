import type { LearningLevel } from "./ai-learning-mode";
import type { SelfPacedStep } from "./coder-teaching-curriculum";

export function selfPacedPathFromModules(
  modules: Array<{ title: string; description: string }>,
  level: LearningLevel,
): SelfPacedStep[] {
  const count = level === "beginner" ? 3 : level === "intermediate" ? 5 : modules.length;
  return modules.slice(0, Math.max(1, Math.min(modules.length, count))).map((module, index) => ({
    order: index + 1,
    title: module.title,
    description: module.description,
    estimatedMinutes: level === "beginner" ? 15 : level === "intermediate" ? 25 : 40,
    moduleTitle: module.title,
  }));
}
