// Reading groups: a name, members (the owner's friends) and posts.

export const GROUP_NAME_MAX = 80;
export const GROUP_POST_MAX = 2000;

export function parseGroupName(value: unknown): { name: string } | { error: string } {
  const name = typeof value === "string" ? value.trim() : "";
  if (!name) return { error: "Give the group a name." };
  if (name.length > GROUP_NAME_MAX)
    return { error: `Group names can be up to ${GROUP_NAME_MAX} characters.` };
  return { name };
}

export function parseGroupPost(value: unknown): { body: string } | { error: string } {
  const body = typeof value === "string" ? value.trim() : "";
  if (!body) return { error: "Write something first." };
  if (body.length > GROUP_POST_MAX)
    return { error: `Posts can be up to ${GROUP_POST_MAX.toLocaleString("en-US")} characters.` };
  return { body };
}
