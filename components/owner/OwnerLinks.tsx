"use client";

import Link from "next/link";

import { useOwner } from "./useOwner";

/** Two doors only the owner can see: they are not in the page until a session is. */
export function OwnerLinks() {
  const owner = useOwner();
  if (!owner.session) return null;
  return (
    <>
      <Link href="/drafts">المسودات</Link>
      <Link href="/review">مراجعة</Link>
    </>
  );
}
