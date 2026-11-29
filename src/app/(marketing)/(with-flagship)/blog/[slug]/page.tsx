import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BlogShareButtons } from "@/components/blog/BlogShareButtons";
import { BlogTrialCta } from "@/components/blog/BlogTrialCta";
import { BlogViewTracker } from "@/components/blog/BlogViewTracker";
import { JsonLdScript } from "@/components/seo/JsonLdScript";
import {
  blogPostAbsoluteUrl,
  blogShareImagePath,
  getPublishedBlogPostBySlug,
  listPublishedBlogSlugs,
  listRelatedBlogPosts,
  sizedCoverSrc,
} from "@/lib/blog/public";
import {
  blogArticleJsonLd,
  blogBreadcrumbJsonLd,
  blogFaqJsonLd,
  expandFlattenedBlogFaq,
  extractBlogFaqs,
} from "@/lib/blog/schema";
import { ROUTES } from "@/lib/routes";
import {
  absoluteUrl,
  DEFAULT_OG_IMAGE_HEIGHT,
  DEFAULT_OG_IMAGE_PATH,
  DEFAULT_OG_IMAGE_WIDTH,
} from "@/lib/seo";
import { clampMetaDescription, clampMetaTitle } from "@/lib/seo/meta-budget";
import { FinalMarketingCta } from "@/components/marketing/elevation/MarketingSections";
import { SITE_NAME } from "@/lib/site";

/** ISR — post HTML is cached; view counts update client-side. */
export const revalidate = 60;

type Props = { params: Promise<{ slug: string }> };

export async function generateStaticParams() {
  try {
    const slugs = await listPublishedBlogSlugs();
    return slugs.map((slug) => ({ slug }));
  } catch {
    return [];
  }
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const post = await getPublishedBlogPostBySlug(slug);
  if (!post) return { title: "Post not found" };

  const rawTitle = post.metaTitle || post.title;
  const title = clampMetaTitle(rawTitle);
  const description = clampMetaDescription(
    post.metaDescription || post.excerpt || `${post.title} — board exam prep tips from ${SITE_NAME}.`
  );
  const url = blogPostAbsoluteUrl(post.slug);
  const sharePath = blogShareImagePath(post.slug);
  const coverAbsolute = sharePath
    ? absoluteUrl(sharePath)
    : post.coverImage
      ? post.coverImage.startsWith("http")
        ? post.coverImage
        : absoluteUrl(post.coverImage)
      : absoluteUrl(DEFAULT_OG_IMAGE_PATH);
  const shareSize = sharePath
    ? { width: 1200, height: 630 }
    : { width: DEFAULT_OG_IMAGE_WIDTH, height: DEFAULT_OG_IMAGE_HEIGHT };

  return {
    title: { absolute: title },
    description,
    openGraph: {
      title,
      description,
      type: "article",
      url,
      publishedTime: post.publishedAt ?? undefined,
      modifiedTime: post.updatedAt ?? post.publishedAt ?? undefined,
      images: [{ url: coverAbsolute, alt: post.title, ...shareSize }],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [coverAbsolute],
    },
    alternates: { canonical: url },
  };
}

function formatDate(iso: string | null) {
  if (!iso) return "";
  return new Date(iso).toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}

/** Extract h2/h3 headings for a simple sticky TOC. */
function extractToc(html: string): { id: string; text: string; level: 2 | 3 }[] {
  const matches = [...html.matchAll(/<h([23])[^>]*>(.*?)<\/h\1>/gi)];
  return matches.map((m, i) => {
    const level = Number(m[1]) as 2 | 3;
    const text = m[2].replace(/<[^>]+>/g, "").trim();
    const id = `section-${i}-${text.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 40)}`;
    return { id, text, level };
  });
}

function injectHeadingIds(html: string, toc: { id: string }[]): string {
  let i = 0;
  return html.replace(/<h([23])([^>]*)>/gi, (_full, level, attrs) => {
    const id = toc[i]?.id;
    i += 1;
    if (!id) return `<h${level}${attrs}>`;
    if (/\sid=/.test(attrs)) return `<h${level}${attrs}>`;
    return `<h${level}${attrs} id="${id}">`;
  });
}

export default async function BlogPostPage({ params }: Props) {
  const { slug } = await params;
  const post = await getPublishedBlogPostBySlug(slug);
  if (!post) notFound();

  const related = await listRelatedBlogPosts(post.slug, post.category, 3);
  const isNclexPlan = post.slug === "nclex-study-plan-rn-pn";
  const source = isNclexPlan
    ? post.content.replace(/<p>(?:(?!<\/p>)[\s\S])*Try for free(?:(?!<\/p>)[\s\S])*<\/p>/gi, "")
    : post.content;
  const body = expandFlattenedBlogFaq(source);
  const toc = extractToc(body);
  const html = injectHeadingIds(body, toc);
  const url = blogPostAbsoluteUrl(post.slug);
  const description = clampMetaDescription(
    post.metaDescription || post.excerpt || `${post.title} — board exam prep from ${SITE_NAME}.`
  );
  const faqs = blogFaqJsonLd(extractBlogFaqs(post.content));
  const sharePath = blogShareImagePath(post.slug);
  const coverAbsolute = sharePath
    ? absoluteUrl(sharePath)
    : post.coverImage
      ? post.coverImage.startsWith("http")
        ? post.coverImage
        : absoluteUrl(post.coverImage)
      : null;
  const updatedLabel = formatDate(post.updatedAt);
  const publishedLabel = formatDate(post.publishedAt);
  const showUpdated = Boolean(updatedLabel && updatedLabel !== publishedLabel);

  return (
    <>
      <JsonLdScript
        data={blogArticleJsonLd({
          title: post.title,
          description,
          slug: post.slug,
          publishedAt: post.publishedAt,
          updatedAt: post.updatedAt,
          authorName: post.authorName,
          imageUrl: coverAbsolute,
        })}
      />
      <JsonLdScript
        data={blogBreadcrumbJsonLd({
          title: post.title,
          slug: post.slug,
          category: post.category,
        })}
      />
      {faqs ? <JsonLdScript data={faqs} /> : null}
      <BlogViewTracker slug={post.slug} />
      <article className="aee-blog-article">
        <div className="aee-blog-article-inner apple-animate-in">
          <nav className="aee-blog-crumb" aria-label="Breadcrumb">
            <Link href={ROUTES.blog}>Blog</Link>
            <span aria-hidden="true">/</span>
            <Link href={`${ROUTES.blog}?category=${encodeURIComponent(post.category)}`}>
              {post.category}
            </Link>
          </nav>

          <header className="mt-8">
            <p className="aee-blog-meta">
              <span>{post.category}</span>
              <span aria-hidden>·</span>
              <span>{post.readTime} min read</span>
            </p>
            <h1 className="aee-blog-article-title">{post.title}</h1>
            <p className="aee-blog-byline">
              {publishedLabel ? `Published ${publishedLabel}` : null}
              {showUpdated ? ` · Updated ${updatedLabel}` : null}
              {post.authorName ? ` · ${post.authorName}` : ""}
            </p>
            {post.excerpt ? (
              <p className="mt-5 text-lg leading-relaxed text-[var(--color-ink-muted)]">
                {post.excerpt}
              </p>
            ) : null}
            {post.coverImage ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={sizedCoverSrc(post.coverImage, 960) ?? post.coverImage}
                alt={post.title}
                width={1168}
                height={784}
                className="aee-blog-article-cover"
                decoding="async"
                loading="lazy"
                fetchPriority="low"
              />
            ) : null}
            <div className="mt-7 flex items-center justify-between gap-4 border-y border-[var(--color-border)] py-4">
              <BlogShareButtons url={url} title={post.title} />
            </div>
          </header>

          {toc.length > 1 ? (
            <div className="mt-8 rounded-2xl bg-[var(--color-surface)] px-5 py-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-[var(--color-ink-muted)]">
                On this page
              </p>
              <ul className="mt-3 space-y-2 text-sm">
                {toc.map((item) => (
                  <li key={item.id} className={item.level === 3 ? "pl-3" : ""}>
                    <a
                      href={`#${item.id}`}
                      className="text-[var(--color-ink-muted)] hover:text-[var(--color-accent)]"
                    >
                      {item.text}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          <div
            className="prose prose-neutral mt-10 max-w-none dark:prose-invert prose-headings:scroll-mt-24 prose-headings:tracking-tight prose-a:text-[var(--color-accent)] prose-p:leading-relaxed"
            dangerouslySetInnerHTML={{ __html: html }}
          />

          <BlogTrialCta />

          {post.authorName ? (
            <aside className="mt-14 flex items-center gap-4 border-t border-[var(--color-border)] pt-8">
              {post.authorImage ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={post.authorImage}
                  alt={post.authorName}
                  width={56}
                  height={56}
                  className="h-14 w-14 rounded-full object-cover"
                  decoding="async"
                  loading="lazy"
                />
              ) : (
                <div className="flex h-14 w-14 items-center justify-center rounded-full bg-[var(--color-surface)] text-base font-bold text-[var(--color-ink)]">
                  {post.authorName.slice(0, 1)}
                </div>
              )}
              <div>
                <p className="font-semibold text-[var(--color-ink)]">{post.authorName}</p>
                <p className="text-sm text-[var(--color-ink-muted)]">
                  Study notes from {SITE_NAME}
                </p>
              </div>
            </aside>
          ) : null}

          {related.length > 0 ? (
            <nav className="mt-14 border-t border-[var(--color-border)] pt-10" aria-label="Related">
              <h2 className="text-sm font-semibold uppercase tracking-wide text-[var(--color-ink-muted)]">
                More to read
              </h2>
              <ul className="mt-5 space-y-4">
                {related.map((r) => (
                  <li key={r.id}>
                    <Link
                      href={`/blog/${r.slug}`}
                      className="group block rounded-2xl px-1 py-2 transition hover:bg-[var(--color-surface)]"
                    >
                      <p className="text-xs font-semibold uppercase tracking-wide text-[var(--color-ink-muted)]">
                        {r.category}
                      </p>
                      <p className="mt-1 text-lg font-semibold tracking-tight text-[var(--color-ink)] group-hover:text-[var(--color-accent)]">
                        {r.title}
                      </p>
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          ) : null}
        </div>
      </article>
      {isNclexPlan ? null : (
        <FinalMarketingCta title="Practice the questions these notes point to." />
      )}
    </>
  );
}
