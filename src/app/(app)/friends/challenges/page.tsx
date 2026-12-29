import type { Metadata } from "next";

import { getChallengeBookChoices, getChallenges } from "@/data/challenges";
import { getMyFriends } from "@/data/groups";
import { localToday } from "@/utils/local-today";
import { requireUser } from "@/utils/supabase/server";

import { ChallengesView } from "../ChallengesView";
import { FriendsHeader } from "../FriendsNav";

export const metadata: Metadata = { title: "Challenges · Friends" };

/** Friends › Challenges: one-on-one races, progress taken from what each of you logs. */
export default async function FriendsChallengesPage() {
  const thisYear = Number((await localToday()).slice(0, 4));
  const [challenges, friends, books, { claims }] = await Promise.all([
    getChallenges(),
    getMyFriends(),
    getChallengeBookChoices(),
    requireUser(),
  ]);
  return (
    <>
      <FriendsHeader title="Friendly races" />
      <ChallengesView
        challenges={challenges}
        friends={friends}
        books={books}
        viewerId={claims.sub}
        thisYear={thisYear}
      />
    </>
  );
}
