"use client";

import { useEffect, useMemo, useState } from "react";

import type { Outline } from "@/lib/entry-tree";

/**
 * The navigator for an entry that is divided into chapters.
 *
 * Three jobs:
 *   1. show the whole plan, with the chapter you are in marked;
 *   2. carry you to a part and open it, because the chapters are collapsed and
 *      a link into a closed chapter would otherwise land on nothing;
 *   3. keep one chapter open at a time, so the page never becomes a wall.
 */
export function EntryOutline({ outline }: { outline: Outline }) {
  const index = useMemo(() => {
    const lessonOf = new Map<string, string>();
    const titleOf = new Map<string, string>();
    const lessonNumber = new Map<string, number>();

    outline.lessons.forEach((lesson, i) => {
      lessonNumber.set(lesson.slug, i + 1);
      lessonOf.set(lesson.slug, lesson.slug);
      titleOf.set(lesson.slug, lesson.title);
      for (const topic of lesson.topics) {
        lessonOf.set(topic.slug, lesson.slug);
        titleOf.set(topic.slug, topic.title);
        for (const sub of topic.subtopics) {
          lessonOf.set(sub.slug, lesson.slug);
          titleOf.set(sub.slug, sub.title);
        }
      }
    });

    return { lessonOf, titleOf, lessonNumber };
  }, [outline]);

  const [activeSlug, setActiveSlug] = useState<string>(outline.lessons[0]?.slug ?? "");

  // Where you are: the topmost part currently on screen.
  useEffect(() => {
    const sections = Array.from(document.querySelectorAll<HTMLElement>("[data-node]"));
    if (sections.length === 0) return;

    const seen = new Map<string, number>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          seen.set(entry.target.id, entry.isIntersecting ? entry.boundingClientRect.top : Number.NaN);
        }
        let best: string | null = null;
        let bestTop = Number.POSITIVE_INFINITY;
        for (const [id, top] of seen) {
          if (Number.isNaN(top)) continue;
          if (top < bestTop) {
            bestTop = top;
            best = id;
          }
        }
        if (best) setActiveSlug(best);
      },
      { rootMargin: "-72px 0px -55% 0px", threshold: 0 },
    );

    sections.forEach((section) => observer.observe(section));
    return () => observer.disconnect();
  }, []);

  // A link into a closed chapter has to open it first, then go there. This also
  // makes every plan link a "open and show me" link rather than a dead jump.
  useEffect(() => {
    const reveal = (hash: string, smooth: boolean) => {
      const id = decodeURIComponent(hash.replace(/^#/, ""));
      if (!id) return;
      const target = document.getElementById(id);
      if (!target) return;

      let node: HTMLElement | null = target;
      while (node) {
        if (node instanceof HTMLDetailsElement) node.open = true;
        node = node.parentElement;
      }
      // One chapter at a time, even before the browser's own toggle event runs.
      document.querySelectorAll<HTMLDetailsElement>("details.lesson").forEach((chapter) => {
        if (!chapter.contains(target)) chapter.open = false;
      });
      // Opening a chapter changes the page height, so the jump is repeated once
      // the new layout exists. Without this a deep link can land past the end.
      const jump = () => target.scrollIntoView({ block: "start", behavior: smooth ? "smooth" : "auto" });
      window.requestAnimationFrame(() => {
        window.requestAnimationFrame(jump);
        window.setTimeout(jump, 120);
      });
    };

    if (window.location.hash) reveal(window.location.hash, false);

    const onHash = () => reveal(window.location.hash, true);
    window.addEventListener("hashchange", onHash);

    const onClick = (event: MouseEvent) => {
      const anchor = (event.target as HTMLElement | null)?.closest?.('a[href^="#"]');
      const href = anchor?.getAttribute("href");
      if (!href) return;
      window.setTimeout(() => reveal(href, true), 0);
    };
    document.addEventListener("click", onClick);

    // One chapter open at a time, wherever it was opened from.
    const onToggle = (event: Event) => {
      const opened = event.target;
      if (!(opened instanceof HTMLDetailsElement) || !opened.open) return;
      if (!opened.classList.contains("lesson")) return;
      document.querySelectorAll<HTMLDetailsElement>("details.lesson").forEach((other) => {
        if (other !== opened) other.open = false;
      });
    };
    document.addEventListener("toggle", onToggle, true);

    return () => {
      window.removeEventListener("hashchange", onHash);
      document.removeEventListener("click", onClick);
      document.removeEventListener("toggle", onToggle, true);
    };
  }, []);

  const activeLesson = index.lessonOf.get(activeSlug) ?? outline.lessons[0]?.slug ?? "";
  const activeTitle = index.titleOf.get(activeSlug) ?? outline.lessons[0]?.title ?? "";
  const activeNumber = index.lessonNumber.get(activeLesson) ?? 1;

  return (
    <>
      <nav className="plan" id="outline" aria-label="خطة الدرس">
        <p className="plan__head">
          <span className="kk-label">خطة الدرس</span>
          <span className="plan__count">
            {outline.lessonCount} فصول · {outline.topicCount} موضوع
            {outline.subtopicCount > 0 ? ` · ${outline.subtopicCount} موضوع فرعي` : ""}
          </span>
        </p>

        <ol className="plan__lessons">
          {outline.lessons.map((lesson, i) => {
            const inside = index.lessonOf.get(activeSlug) === lesson.slug;
            return (
              <li key={lesson.slug} className="plan__lesson-item" data-open={inside ? "true" : undefined}>
                <a
                  className="plan__lesson"
                  href={`#${encodeURIComponent(lesson.slug)}`}
                  data-active={inside ? "true" : undefined}
                >
                  <span className="plan__num">{String(i + 1).padStart(2, "0")}</span>
                  <span>{lesson.title}</span>
                </a>
                {lesson.topics.length > 0 ? (
                  <ul className="plan__topics">
                    {lesson.topics.map((topic) => (
                      <li key={topic.slug}>
                        <a
                          href={`#${encodeURIComponent(topic.slug)}`}
                          data-active={activeSlug === topic.slug ? "true" : undefined}
                        >
                          {topic.title}
                        </a>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </li>
            );
          })}
        </ol>
      </nav>

      <div className="youarehere" aria-live="polite">
        <a className="youarehere__back" href="#outline">
          الفهرس
        </a>
        <span className="youarehere__now">{activeTitle}</span>
        <span className="youarehere__count" data-short={`${activeNumber}/${outline.lessonCount}`}>
          الفصل {activeNumber} من {outline.lessonCount}
        </span>
      </div>
    </>
  );
}
