import { getEntry, listPublished } from "@/lib/entries";
import { shortDate } from "@/lib/format";
import { countTags } from "@/lib/search";
import { renderCard } from "@/lib/og/card";

export const runtime = "nodejs";

async function homeCard(origin: string): Promise<ArrayBuffer> {
  const entries = await listPublished();
  const tags = countTags(entries).slice(0, 3).map((item) => item.tag);
  return renderCard(origin, {
    title: "اللي بتعلمه، مكتوب.",
    summary:
      "كل حاجة بتعلمها بتتحوّل لمدخلة واحدة بنفس الشكل: نقاط، مصطلحات، والكود لو فيه.",
    tags,
    kicker: `دفتر تعلّم مفتوح · ${entries.length} مدخلات`,
  });
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ slug: string }> },
): Promise<Response> {
  const { slug } = await params;
  const name = decodeURIComponent(slug);
  const origin = new URL(request.url).origin;

  let card: ArrayBuffer;
  if (name === "home") {
    card = await homeCard(origin);
  } else {
    const entry = await getEntry(name);
    if (!entry) return new Response("Not found", { status: 404 });
    card = await renderCard(origin, {
      title: entry.title,
      summary: entry.summary,
      tags: entry.tags,
      meta: shortDate(entry.publishedAt),
    });
  }

  return new Response(new Blob([card], { type: "image/png" }), {
    headers: {
      "Content-Type": "image/png",
      "Cache-Control": "public, max-age=0, s-maxage=3600, stale-while-revalidate=86400",
    },
  });
}
