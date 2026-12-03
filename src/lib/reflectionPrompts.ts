import type { ReflectionType } from '../db/types';

export interface Prompt { key: string; q: string; /** marks answers surfaced in insights */ role?: 'takeaway' | 'next' | 'progress' | 'open' }

export const TYPE_LABEL: Record<ReflectionType, string> = {
  learning: 'Learning',
  project: 'Project Progress',
  personal: 'Personal',
  daily: 'Daily Reflection',
  general: 'General',
};

export const TYPE_HINT: Record<ReflectionType, string> = {
  learning: 'Capture knowledge and discoveries',
  project: 'Progress, decisions, next steps',
  personal: 'Thoughts and perspectives',
  daily: 'Review the overall day',
  general: 'Anything, no structure',
};

export const PROMPTS: Record<ReflectionType, Prompt[]> = {
  learning: [
    { key: 'learned', q: 'What did I learn?' },
    { key: 'takeaways', q: 'What are the key takeaways?', role: 'takeaway' },
    { key: 'open', q: 'What do I still need to understand?', role: 'open' },
  ],
  project: [
    { key: 'accomplished', q: 'What did I accomplish?', role: 'progress' },
    { key: 'reached', q: 'Where have I reached?', role: 'progress' },
    { key: 'challenges', q: 'What challenges am I facing?' },
    { key: 'next', q: 'What is the next step?', role: 'next' },
  ],
  personal: [
    { key: 'thinking', q: 'What am I thinking about?' },
    { key: 'see', q: 'How do I see the situation?' },
    { key: 'changed', q: 'Has my perspective changed?' },
  ],
  daily: [
    { key: 'well', q: 'What went well today?' },
    { key: 'better', q: 'What could have gone better?' },
    { key: 'tomorrow', q: 'What should I focus on tomorrow?', role: 'next' },
  ],
  general: [],
};

export function answersByRole(answers: Record<string, string>, type: ReflectionType, role: Prompt['role']) {
  return PROMPTS[type].filter((p) => p.role === role).map((p) => answers?.[p.key]?.trim()).filter(Boolean) as string[];
}
