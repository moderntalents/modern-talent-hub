// Every profiles column a browser session may read: all of them except phone, which migration 0028 makes
// unreadable outside the server. Use this instead of "*" — selecting "*" as the signed-in person is refused
// by the database. Phone numbers come from lib/profile-phone.ts.
export const PROFILE_VISIBLE_COLUMNS = "id, role, full_name, avatar_url, created_at, updated_at" as const;
