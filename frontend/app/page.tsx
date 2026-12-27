import { redirect } from "next/navigation";

/** L'accueil est la collection. Les anciens liens de recherche mènent au radar. */
export default function Home({ searchParams }: { searchParams: { q?: string | string[] } }) {
  const { q } = searchParams;
  redirect(typeof q === "string" ? `/radar?q=${encodeURIComponent(q)}` : "/collection");
}
