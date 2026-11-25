import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { TopicsScreen } from "@/components/TopicsScreen";
import { SUBJECTS, subjectBySlug } from "@/lib/subjects";

export function generateStaticParams() {
  return SUBJECTS.map((s) => ({ subject: s.slug }));
}

export async function generateMetadata({ params }: PageProps<"/subjects/[subject]">): Promise<Metadata> {
  const subject = subjectBySlug((await params).subject);
  return { title: subject ? `${subject.label} topics · Study Twin` : "Study Twin" };
}

export default async function SubjectTopicsPage({ params }: PageProps<"/subjects/[subject]">) {
  const subject = subjectBySlug((await params).subject);
  if (!subject) notFound();
  return <TopicsScreen subject={subject} />;
}
