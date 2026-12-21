"use client";

import { useCallback, useEffect, useState } from "react";
import { createClient, type Session, type SupabaseClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

/**
 * The same client and the same storage key the tracker uses, so one sign-in
 * covers both pages.
 */
export const ownerClient: SupabaseClient | null =
  url && anonKey ? createClient(url, anonKey, { auth: { storageKey: "kk-tracker" } }) : null;

export type Owner = {
  /** false until the stored session has been read: nothing is shown before that. */
  ready: boolean;
  session: Session | null;
  email: string | null;
  signIn: (email: string, password: string) => Promise<string | null>;
  signOut: () => Promise<void>;
};

export function useOwner(): Owner {
  const [ready, setReady] = useState(false);
  const [session, setSession] = useState<Session | null>(null);

  useEffect(() => {
    if (!ownerClient) {
      setReady(true);
      return;
    }
    let alive = true;
    ownerClient.auth.getSession().then(({ data }) => {
      if (!alive) return;
      setSession(data.session ?? null);
      setReady(true);
    });
    const { data: listener } = ownerClient.auth.onAuthStateChange((_event, next) => {
      setSession(next);
      setReady(true);
    });
    return () => {
      alive = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  const signIn = useCallback(async (email: string, password: string) => {
    if (!ownerClient) return "الدخول مش متظبط على السيرفر.";
    const { error } = await ownerClient.auth.signInWithPassword({
      email: email.trim().toLowerCase(),
      password,
    });
    return error ? "الإيميل أو الباسورد غلط." : null;
  }, []);

  const signOut = useCallback(async () => {
    await ownerClient?.auth.signOut();
  }, []);

  return { ready, session, email: session?.user.email ?? null, signIn, signOut };
}

/**
 * Every owner call carries the session token; the route checks it before it
 * writes. `path` picks which owner route: entries by default, review for the
 * daily cards.
 */
export async function ownerFetch(
  session: Session,
  init: RequestInit,
  path = "/api/entries/admin",
): Promise<Response> {
  return fetch(path, {
    ...init,
    cache: "no-store",
    headers: {
      ...(init.headers ?? {}),
      Authorization: `Bearer ${session.access_token}`,
      "Content-Type": "application/json",
    },
  });
}

/** One entry as the owner route hands it back. */
export type AdminEntry = {
  id: string;
  slug: string;
  title: string;
  summary: string;
  takeaway: string;
  tags: string[];
  points: string[];
  status: "draft" | "published";
  published_at: string | null;
  created_at: string;
  parts: number;
};
