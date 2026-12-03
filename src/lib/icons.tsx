import {
  HeartPulse, BookOpen, Briefcase, Hammer, Wallet, Sprout, Sun, Users, Circle, Dumbbell, Brain, Palette,
  Music, Plane, Home, Leaf, Coffee, Code, PenLine, Star, Target, Globe, Camera, Moon, type LucideIcon,
} from 'lucide-react';

export const CATEGORY_ICONS: Record<string, LucideIcon> = {
  'heart-pulse': HeartPulse, 'book-open': BookOpen, briefcase: Briefcase, hammer: Hammer, wallet: Wallet,
  sprout: Sprout, sun: Sun, users: Users, circle: Circle, dumbbell: Dumbbell, brain: Brain, palette: Palette,
  music: Music, plane: Plane, home: Home, leaf: Leaf, coffee: Coffee, code: Code, pen: PenLine, star: Star,
  target: Target, globe: Globe, camera: Camera, moon: Moon,
};

export function CatIcon({ name, size = 16, className }: { name?: string; size?: number; className?: string }) {
  const I = (name && CATEGORY_ICONS[name]) || Circle;
  return <I size={size} strokeWidth={1.75} className={className} />;
}
