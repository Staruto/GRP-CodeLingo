import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { ProblemMarkdown } from "@/components/problems/problem-markdown";
import { getEditorial } from "@/server/editorial";

export const metadata = { title: "Editorial", robots: { index: false } };

export default async function EditorialPage({ params }: PageProps<"/editorial/[slug]">) {
  await connection();
  const { slug } = await params;
  const editorial = await getEditorial(slug);
  if (!editorial) notFound();

  return (
    <article className="space-y-6">
      <Link href={`/problems/${slug}`} className="text-link">Back to problem {slug}</Link>
      <h1 className="page-heading">Editorial · {editorial.title}</h1>
      {editorial.locked ? (
        <p>Submit an attempt to unlock the editorial.</p>
      ) : (
        <>
          <section aria-labelledby="answer-heading" className="space-y-3">
            <h2 id="answer-heading" className="section-heading">Answer</h2>
            <pre className="overflow-x-auto whitespace-pre-wrap break-words rounded-md border border-border p-4"><code>{editorial.answer}</code></pre>
          </section>
          <section aria-labelledby="explanation-heading" className="space-y-3">
            <h2 id="explanation-heading" className="section-heading">Explanation</h2>
            <ProblemMarkdown markdown={editorial.explanation} />
          </section>
        </>
      )}
    </article>
  );
}
