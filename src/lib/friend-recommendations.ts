export type FriendSuggestion = { title: string; author: string; friends: number; averageRating: number };
export type FriendBook = { title: string; author: string; user_id: string; rating: number | null; favorite: boolean };

const key = (title: string, author: string) =>
  `${title.toLowerCase().normalize("NFKC").replace(/[^a-z0-9]+/g, " ").trim()}|${author.toLowerCase().normalize("NFKC").replace(/[^a-z0-9]+/g, " ").trim()}`;

/** Count each accepted friend once per title/author (multiple editions do not double-vote).
 * All rows must already be protected by Supabase friendship RLS.
 */
export function rankFriendBooks(friendBooks: FriendBook[], ownBooks: Pick<FriendBook,"title"|"author">[]): FriendSuggestion[] {
  const owned = new Set(ownBooks.map((b) => key(b.title, b.author)));
  const byTitle = new Map<string, { title: string; author: string; owners: Map<string, number> }>();
  for (const b of friendBooks) {
    if (!b.title?.trim() || !b.author?.trim() || (!b.favorite && Number(b.rating) < 4)) continue;
    const id = key(b.title,b.author);
    if (owned.has(id)) continue;
    const item = byTitle.get(id) ?? { title: b.title, author: b.author, owners: new Map<string,number>() };
    // Keep the highest rating for each friend's editions, never count that friend twice.
    item.owners.set(b.user_id, Math.max(item.owners.get(b.user_id) ?? 0, Number(b.rating) || 0));
    byTitle.set(id,item);
  }
  return [...byTitle.values()].map((item) => {
    const ratings = [...item.owners.values()].filter(x => x > 0);
    return { title: item.title, author: item.author, friends: item.owners.size,
      averageRating: ratings.length ? ratings.reduce((a,b)=>a+b,0)/ratings.length : 0 };
  }).sort((a,b)=>b.friends-a.friends || b.averageRating-a.averageRating || a.title.localeCompare(b.title)).slice(0,6);
}
