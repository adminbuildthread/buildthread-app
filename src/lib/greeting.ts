export function timeGreeting(date: Date): 'Good Morning' | 'Good Afternoon' | 'Good Evening' {
  const hour = date.getHours();
  if (hour < 12) {
    return 'Good Morning';
  }
  if (hour < 17) {
    return 'Good Afternoon';
  }
  return 'Good Evening';
}

export function msUntilNextGreeting(date: Date): number {
  const next = new Date(date);
  const hour = date.getHours();
  if (hour < 12) {
    next.setHours(12, 0, 0, 0);
  } else if (hour < 17) {
    next.setHours(17, 0, 0, 0);
  } else {
    next.setDate(next.getDate() + 1);
    next.setHours(0, 0, 0, 0);
  }
  return Math.max(next.getTime() - date.getTime(), 1000);
}

function titledWord(word: string): string {
  if (!word) {
    return '';
  }
  return word.charAt(0).toUpperCase() + word.slice(1);
}

export function accountName(profileName: string, email: string): string {
  const saved = profileName.trim();
  if (saved) {
    return saved;
  }
  const local = (email.split('@')[0] ?? '').trim();
  if (!local) {
    return '';
  }
  return local
    .split(/[._+-]+/)
    .map(titledWord)
    .filter(Boolean)
    .join(' ');
}

export function greetingLine(date: Date, name: string): string {
  const greeting = timeGreeting(date);
  const trimmed = name.trim();
  return trimmed ? `${greeting}, ${trimmed}` : greeting;
}
