import { AI_CREATOR_CATALOG, type AiCreatorCatalogEntry } from "./ai-creator-catalog";
import { AI_HUB_CATEGORY_GROUPS, hubGroupIdForCategory } from "./ai-hub-navigation";

export type SchoolTeacher = AiCreatorCatalogEntry & { groupId: string };

export type SchoolSubject = {
  id: string;
  label: string;
  emoji: string;
  blurb: string;
  teachers: SchoolTeacher[];
};

const BUILDER_IDS = ["ai-coder-001", "ai-game-dev-001", "ai-blockchain-001", "ai-logo-brand-001"];

function asTeacher(entry: AiCreatorCatalogEntry): SchoolTeacher {
  return { ...entry, groupId: hubGroupIdForCategory(entry.category) };
}

export function schoolSubjects(): SchoolSubject[] {
  const byId = new Map(AI_CREATOR_CATALOG.map((entry) => [entry.id, entry]));
  const builders = BUILDER_IDS.map((id) => byId.get(id)).filter((entry): entry is AiCreatorCatalogEntry => Boolean(entry));
  const subjects: SchoolSubject[] = [
    {
      id: "builders",
      label: "Build with code",
      emoji: "💻",
      blurb: "Websites, apps, games, logos, and teaching blockchains. The teacher writes the files and explains the lines.",
      teachers: builders.map(asTeacher),
    },
  ];
  for (const group of AI_HUB_CATEGORY_GROUPS) {
    if (!group.categories.length) continue;
    const teachers = AI_CREATOR_CATALOG.filter((entry) => group.categories.includes(entry.category)).map(asTeacher);
    if (!teachers.length) continue;
    subjects.push({
      id: group.id,
      label: group.label,
      emoji: group.emoji,
      blurb: "Lessons, practice, and a study record. This is education, not a license.",
      teachers,
    });
  }
  return subjects;
}
