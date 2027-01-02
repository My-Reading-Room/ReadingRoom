import type { Metadata } from "next";
import Link from "next/link";

import { IDLE_DAYS } from "@/lib/session-policy";

export const metadata: Metadata = { title: "Privacy" };

/**
 * What other people can see and what the app stores (#16). Public, so it can be
 * read before signing up. Keep it in step with the database rules: friends read
 * through can_view_full(), group members through the group feed, and notes,
 * plans and My shelves are owner-only (supabase/tests).
 */
export default function PrivacyPage() {
  return (
    <main className="privacy-page">
      <p className="eyebrow">My Reading Room</p>
      <h1 className="heading">Privacy</h1>
      <p className="subtitle">
        Your reading is private unless you choose to share it. Here is exactly who can see what, and
        what the app keeps.
      </p>

      <h2 className="section-title">Friends</h2>
      <p>
        You become friends when someone accepts your request, or when someone uses a friend code you
        gave them. Friends can see, but never change:
      </p>
      <ul>
        <li>
          your library: books, shelves (want to read, reading, finished), ratings, dates and
          rereads;
        </li>
        <li>your reading sessions: dates, minutes, pages and how you read;</li>
        <li>your goals, yearly totals and how your bookshelf looks;</li>
        <li>reviews you chose to share with friends.</li>
      </ul>
      <p>
        Either of you can unfriend or block at any time, and access ends on the very next page load.
        That can&apos;t erase anything they already saved, such as a screenshot.
      </p>

      <h2 className="section-title">Groups</h2>
      <p>
        Group members see your name and animal, your posts in the group, and the books you start,
        read and finish, with dates, reading time and your rating. They don&apos;t see your library
        or your notes. Only a group&apos;s owner can add people, and only their friends.
      </p>

      <h2 className="section-title">Only you</h2>
      <ul>
        <li>notes on books and on reading sessions;</li>
        <li>reading plans;</li>
        <li>the shelves you make under My shelves;</li>
        <li>reviews you keep private;</li>
        <li>your email address.</li>
      </ul>

      <h2 className="section-title">Your name and email</h2>
      <p>
        Your display name and animal are shown to your friends, to members of groups you&apos;re in,
        and to anyone you send a friend request to. Your email is used to sign in and to receive
        friend requests; it is never shown to other readers. When someone asks you to be friends by
        email, they typed your address themselves, and the app never tells them whether it has an
        account.
      </p>
      <p>
        Likes and comments are seen by whoever can see the thing you liked or commented on.
        Challenges are seen only by the two people in them.
      </p>

      <h2 className="section-title">Friend codes</h2>
      <p>
        Whoever uses one of your codes becomes your friend straight away, so give each code only to
        the person you mean. Codes work once, last 7 days, and can be cancelled in Settings until
        they&apos;re used.
      </p>

      <h2 className="section-title">What is stored, and where</h2>
      <ul>
        <li>
          Your account and reading records are kept in the app&apos;s database at Supabase; the app
          runs on Vercel. The people who run My Reading Room can access the database to keep the app
          working.
        </li>
        <li>
          Book searches go from our server to Hardcover, Open Library and Google Books. They receive
          what you searched for, not who you are. Covers load in your browser from Open Library and
          Google, which see your device&apos;s address like any website would.
        </li>
        <li>
          Cookies only keep you signed in and note when you last used the app. There are no ads,
          analytics or tracking.
        </li>
        <li>
          Your device keeps a running reading timer and any sessions logged offline until they sync.
          Logging out clears them.
        </li>
        <li>
          You stay signed in until you log out, or after {IDLE_DAYS} days without using the app.
        </li>
      </ul>

      <h2 className="section-title">Your data is yours</h2>
      <p>
        In Settings you can download everything you&apos;ve added as a backup, and delete your
        account. Deleting removes your account and all of your records from the app&apos;s database,
        along with any groups you own.
      </p>

      <p className="privacy-back">
        <Link href="/settings">Settings</Link> · <Link href="/today">Back to the app</Link>
      </p>
    </main>
  );
}
