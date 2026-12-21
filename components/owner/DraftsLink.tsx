"use client";

import Link from "next/link";

import { useOwner } from "./useOwner";

/** A door only the owner can see: it is not in the page until a session is. */
export function DraftsLink() {
  const owner = useOwner();
  if (!owner.session) return null;
  return <Link href="/drafts">المسودات</Link>;
}
