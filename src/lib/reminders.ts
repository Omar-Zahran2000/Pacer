// Reminders without a server: checked whenever the app is open or returns to the
// foreground. Shows a system notification if permitted, otherwise an in-app banner.
import { getSettings, updateSettings, daysSince } from '../db/actions';
import { todayKey } from './dates';
import { db } from '../db/db';

export const notificationsSupported = () => typeof window !== 'undefined' && 'Notification' in window;

export async function requestNotificationPermission() {
  if (!notificationsSupported()) return false;
  return (await Notification.requestPermission()) === 'granted';
}

export interface DueReminder { key: 'goals' | 'reflection' | 'backup'; message: string }

const toMinutes = (hhmm: string) => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + m; };

/** Returns reminders that are due now and marks them shown for today. */
export async function collectDueReminders(now = new Date()): Promise<DueReminder[]> {
  const s = await getSettings();
  const today = todayKey(now);
  const shown = { ...(s.lastReminderShown ?? {}) };
  const mins = now.getHours() * 60 + now.getMinutes();
  const due: DueReminder[] = [];
  if (s.goalReminder && mins >= toMinutes(s.goalReminder) && shown.goals !== today) {
    due.push({ key: 'goals', message: 'Take a minute to look at today’s goals.' });
    shown.goals = today;
  }
  if (s.reflectionReminder && mins >= toMinutes(s.reflectionReminder) && shown.reflection !== today) {
    due.push({ key: 'reflection', message: 'How did today go? A short reflection keeps the thread.' });
    shown.reflection = today;
  }
  if (s.backupReminderDays > 0 && shown.backup !== today) {
    const since = daysSince(s.lastBackupAt);
    if (since >= s.backupReminderDays && (s.lastBackupAt || (await hasData()))) {
      due.push({ key: 'backup', message: s.lastBackupAt ? `Your last backup was ${since} days ago.` : 'You haven’t backed up yet. Your data lives only on this device.' });
      shown.backup = today;
    }
  }
  if (due.length) await updateSettings({ lastReminderShown: shown });
  return due;
}

async function hasData() {
  return (await db.occurrences.count()) + (await db.reflections.count()) > 5;
}

export function showSystemNotification(r: DueReminder) {
  try {
    if (notificationsSupported() && Notification.permission === 'granted' && document.visibilityState !== 'visible') {
      new Notification('Pacer', { body: r.message, icon: 'pwa-192.png', tag: r.key });
      return true;
    }
  } catch { /* some browsers only allow notifications via a service worker */ }
  return false;
}
