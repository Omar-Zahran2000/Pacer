import type { Category } from './types';

// Muted tones that sit inside the Pacer palette rather than fighting it.
export const CATEGORY_COLORS = [
  '#7394AC', '#5E8C7A', '#B08D57', '#9A7AA0', '#C27C6B', '#4F7CA8', '#8A9A5B', '#A86F8E', '#6B8BA4', '#8C8C8C',
];

export const DEFAULT_CATEGORIES: Array<Pick<Category, 'name' | 'color' | 'icon'>> = [
  { name: 'Health & Fitness', color: '#5E8C7A', icon: 'heart-pulse' },
  { name: 'Learning', color: '#7394AC', icon: 'book-open' },
  { name: 'Career', color: '#4F7CA8', icon: 'briefcase' },
  { name: 'Personal Projects', color: '#B08D57', icon: 'hammer' },
  { name: 'Finance', color: '#8A9A5B', icon: 'wallet' },
  { name: 'Personal Growth', color: '#9A7AA0', icon: 'sprout' },
  { name: 'Lifestyle', color: '#C27C6B', icon: 'sun' },
  { name: 'Relationships', color: '#A86F8E', icon: 'users' },
];
