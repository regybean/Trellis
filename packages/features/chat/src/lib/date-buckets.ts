import type { SelectConversationSummary } from '../api/schemas/chat-schema';

export type DateBucket = 'today' | 'week' | 'older';

export const DATE_BUCKET_ORDER: readonly DateBucket[] = [
  'today',
  'week',
  'older',
];

export const DATE_BUCKET_LABELS: Record<DateBucket, string> = {
  today: 'Today',
  week: 'This week',
  older: 'Older',
};

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

export function bucketOf(updatedAt: Date, now: Date): DateBucket {
  const midnight = new Date(now);
  midnight.setHours(0, 0, 0, 0);

  if (updatedAt.getTime() >= midnight.getTime()) return 'today';
  if (updatedAt.getTime() >= now.getTime() - WEEK_MS) return 'week';
  return 'older';
}

export interface GroupedConversations {
  byFolder: Map<string, SelectConversationSummary[]>;
  buckets: Record<DateBucket, SelectConversationSummary[]>;
}

// See ../../docs/adr/0005-folder-storage-split.md
export function groupConversations(
  conversations: readonly SelectConversationSummary[],
  folderIds: ReadonlySet<string>,
  now: Date,
): GroupedConversations {
  const byFolder = new Map<string, SelectConversationSummary[]>();
  const buckets: Record<DateBucket, SelectConversationSummary[]> = {
    today: [],
    week: [],
    older: [],
  };

  for (const c of conversations) {
    if (c.folderId !== null && folderIds.has(c.folderId)) {
      const list = byFolder.get(c.folderId) ?? [];
      list.push(c);
      byFolder.set(c.folderId, list);
    } else {
      buckets[bucketOf(c.updatedAt, now)].push(c);
    }
  }

  return { byFolder, buckets };
}
