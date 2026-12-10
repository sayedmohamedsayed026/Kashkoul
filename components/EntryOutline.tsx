"use client";

import { useEffect, useMemo, useState } from "react";

import type { Outline } from "@/lib/entry-tree";

/**
 * Two things a student needs on a long note: the whole plan up front, and a
 * line that says where they are right now.
 *
 * The bar follows the section you are reading (the sections themselves are
 * rendered on the server and carry `data-node`), and the plan marks the lesson
 * you are inside, not just the exact heading.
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
      { rootMargin: "-80px 0px -60% 0px", threshold: 0 },
    );

    sections.forEach((section) => observer.observe(section));
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const fromHash = decodeURIComponent(window.location.hash.replace(/^#/, ""));
    if (fromHash && index.lessonOf.has(fromHash)) setActiveSlug(fromHash);
  }, [index]);

  const activeLesson = index.lessonOf.get(activeSlug) ?? outline.lessons[0]?.slug ?? "";
  const activeTitle = index.titleOf.get(activeSlug) ?? outline.lessons[0]?.title ?? "";
  const activeNumber = index.lessonNumber.get(activeLesson) ?? 1;

  return (
    <>
      <nav className="plan" id="outline" aria-label="خطة الدرس">
        <p className="plan__head">
          <span className="kk-label">خطة الدرس</span>
          <span className="plan__count">
            {outline.lessonCount} دروس · {outline.topicCount} موضوع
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
          الدرس {activeNumber} من {outline.lessonCount}
        </span>
      </div>
    </>
  );
}
