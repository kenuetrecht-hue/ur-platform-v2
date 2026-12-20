/**
 * Teaching gravity for GameForge starter templates that already have a gravity constant.
 * Pretend game physics only — not the 3D lab, and not plaza walking.
 */

export const FORGE_GAME_GRAVITY_PRESETS = [
  { id: "earth" as const, label: "Earth gravity" },
  { id: "low" as const, label: "Low gravity" },
  { id: "off" as const, label: "Gravity off" },
] as const;

export type ForgeGameGravityPresetId = (typeof FORGE_GAME_GRAVITY_PRESETS)[number]["id"];

const GODOT_GRAVITY: Record<ForgeGameGravityPresetId, number> = {
  earth: 980,
  low: 163,
  off: 0,
};

const HTML5_GRAVITY: Record<ForgeGameGravityPresetId, number> = {
  earth: 0.6,
  low: 0.1,
  off: 0,
};

const EXPO_GRAVITY: Record<ForgeGameGravityPresetId, number> = {
  earth: 0.55,
  low: 0.09,
  off: 0,
};

export function fileHasGravityConstant(path: string, content: string): boolean {
  if (/2d\/default_gravity\s*=/.test(content)) return true;
  if (/\bconst GRAVITY\s*=/.test(content)) return true;
  if (/\bvy \+=\s*[0-9.]+/.test(content)) return true;
  if (path.endsWith(".gd") && /\bgravity\b/.test(content)) return true;
  return false;
}

export function filesHaveGravityConstant(files: Array<{ path: string; content: string }>): boolean {
  return files.some((file) => fileHasGravityConstant(file.path, file.content));
}

function replaceGodotGravity(content: string, value: number): string {
  if (/2d\/default_gravity\s*=\s*[0-9.]+/.test(content)) {
    return content.replace(/2d\/default_gravity\s*=\s*[0-9.]+/, `2d/default_gravity=${value}`);
  }
  if (content.includes("[physics]")) {
    return content.replace("[physics]", `[physics]\n2d/default_gravity=${value}`);
  }
  return `${content.trimEnd()}\n\n[physics]\n2d/default_gravity=${value}\n`;
}

function replaceNamedGravity(content: string, value: number): string {
  return content.replace(/\bconst GRAVITY\s*=\s*[0-9.]+/, `const GRAVITY = ${value}`);
}

function replaceHtml5InlineGravity(content: string, value: number): string {
  if (/\bconst GRAVITY\s*=/.test(content)) return replaceNamedGravity(content, value);
  return content.replace(/\bvy \+=\s*[0-9.]+/, `vy += ${value}`);
}

export function applyGravityPresetToFile(
  path: string,
  content: string,
  preset: ForgeGameGravityPresetId,
): string {
  let next = content;
  if (path.endsWith("project.godot") || /2d\/default_gravity\s*=/.test(next)) {
    next = replaceGodotGravity(next, GODOT_GRAVITY[preset]);
  }
  if (/\bconst GRAVITY\s*=/.test(next)) {
    const value = path.endsWith(".tsx") || path.endsWith(".ts") ? EXPO_GRAVITY[preset] : HTML5_GRAVITY[preset];
    next = replaceNamedGravity(next, value);
  } else if (path.endsWith("game.js") || /\bvy \+=\s*[0-9.]+/.test(next)) {
    next = replaceHtml5InlineGravity(next, HTML5_GRAVITY[preset]);
  }
  return next;
}

export function applyGravityPresetToFiles<T extends { path: string; content: string }>(
  files: T[],
  preset: ForgeGameGravityPresetId,
): T[] {
  return files.map((file) => ({
    ...file,
    content: applyGravityPresetToFile(file.path, file.content, preset),
  }));
}
