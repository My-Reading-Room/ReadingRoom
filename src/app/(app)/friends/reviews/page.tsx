import type { Metadata } from "next";

import { getFeedSocial } from "@/data/feed-social";
import { getReviewFeed } from "@/data/reviews";
import { requireUser } from "@/utils/supabase/server";

import { FriendsHeader } from "../FriendsNav";
import { ReviewFeed } from "../ReviewFeed";

export const metadata: Metadata = { title: "Reviews · Friends" };

/** Friends › Reviews: reviews friends shared with you (private ones never appear). */
export default async function FriendsReviewsPage() {
  const [reviews, { claims }] = await Promise.all([getReviewFeed(100), requireUser()]);
  const social = await getFeedSocial(reviews.map((r) => r.book_id));
  return (
    <>
      <FriendsHeader title="What friends thought" />
      <ReviewFeed reviews={reviews} social={social} viewerId={claims.sub} />
    </>
  );
}
