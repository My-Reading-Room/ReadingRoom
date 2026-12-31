// Size limits on friends and groups (#87). The database enforces them
// (20261231235000_social_limits.sql); these copies only decide when to explain.

export const FRIEND_LIMIT = 150;
export const GROUP_MEMBER_LIMIT = 30;

/** Why each limit exists, in the reader's words. Shown beside the info icon. */
export const LIMIT_REASONS = {
  friends: `You have ${FRIEND_LIMIT} friends, the most a reader can have. Friend lists stay at ${FRIEND_LIMIT} so everyone's feed stays quick and personal. Unfriend someone to make room for a new friend.`,
  group: `This group has ${GROUP_MEMBER_LIMIT} members, the most a group can have. Groups stay small so the group feed stays quick and everyone can keep up with each other.`,
} as const;
