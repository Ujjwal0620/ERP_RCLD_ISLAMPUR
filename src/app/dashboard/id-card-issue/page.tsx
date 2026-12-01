import Link from "next/link";
import { redirect } from "next/navigation";
import { requirePermission } from "@/lib/auth";
import IdCardIssueClient, {
  type IssueItem,
} from "@/components/id-card/IdCardIssueClient";
import {
  normalizeIssueCategory,
  normalizeIssueTab,
  parseIssueLimit,
  parseIssuePage,
  queryIdCardIssues,
} from "@/lib/id-card-issue-query";

export const dynamic = "force-dynamic";
type SearchParams = {
  q?: string;
  category?: string;
  page?: string;
  limit?: string;
  tab?: string;
};

export default async function IdCardIssuePage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  try {
    await requirePermission("students.read");
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHENTICATED")
      redirect("/login");
    return (
      <div className="notice-panel">
        <b>Access restricted</b>
        <p>You do not have permission to view the ID card issue register.</p>
      </div>
    );
  }

  const params = await searchParams;
  const q = (params.q || "").trim().slice(0, 100);
  const category = normalizeIssueCategory(params.category);
  const tab = normalizeIssueTab(params.tab);
  const requestedPage = parseIssuePage(params.page);
  const limit = parseIssueLimit(params.limit);
  const { items, total, counts, pagination } = await queryIdCardIssues({
    tab,
    q,
    category,
    page: requestedPage,
    limit,
  });

  const hrefFor = (nextPage: number, nextTab = tab) => {
    const query = new URLSearchParams();
    if (q) query.set("q", q);
    if (category !== "All") query.set("category", category);
    if (nextTab !== "issued") query.set("tab", nextTab);
    if (limit !== 100) query.set("limit", String(limit));
    if (nextPage > 1) query.set("page", String(nextPage));
    const suffix = query.toString();
    return "/dashboard/id-card-issue" + (suffix ? `?${suffix}` : "");
  };

  return (
    <>
      <div className="page-heading">
        <div>
          <span className="eyebrow">STUDENT IDENTITY</span>
          <h1>ID Card Issue</h1>
          <p>
            Issued cards show their permanent ID number; pending students have
            not been issued one yet.
          </p>
        </div>
      </div>

      <nav className="profile-tabs" aria-label="ID card issue status">
        <Link
          className={tab === "issued" ? "active" : ""}
          href={hrefFor(1, "issued")}
          aria-current={tab === "issued" ? "page" : undefined}
        >
          Issued ({counts.issued.toLocaleString("en-IN")})
        </Link>
        <Link
          className={tab === "pending" ? "active" : ""}
          href={hrefFor(1, "pending")}
          aria-current={tab === "pending" ? "page" : undefined}
        >
          Pending ({counts.pending.toLocaleString("en-IN")})
        </Link>
      </nav>

      <form
        className="student-filters"
        action="/dashboard/id-card-issue"
        method="get"
        role="search"
      >
        <input type="hidden" name="tab" value={tab} />
        <label className="student-filter-field">
          <span>Search</span>
          <input
            type="search"
            name="q"
            defaultValue={q}
            placeholder="ID number, registration, name or mobile"
          />
        </label>
        <label className="student-filter-field">
          <span>Category</span>
          <select name="category" defaultValue={category}>
            <option value="All">All</option>
            <option value="Diploma">Diploma</option>
            <option value="Coding for Kids">Coding for Kids</option>
          </select>
        </label>
        <label className="student-filter-field">
          <span>Rows</span>
          <select name="limit" defaultValue={String(limit)}>
            {[25, 50, 100, 500].map((size) => (
              <option key={size} value={size}>
                {size} per page
              </option>
            ))}
          </select>
        </label>
        <button className="primary-action" type="submit">
          Apply filters
        </button>
        {(q || category !== "All" || limit !== 100) && (
          <a className="secondary-action" href={hrefFor(1)}>
            Clear
          </a>
        )}
      </form>

      <IdCardIssueClient
        items={items as IssueItem[]}
        tab={tab}
        counts={{
          total,
          issued: counts.issued,
          pending: counts.pending,
          diploma: counts.diploma,
          coding: counts.coding
        }}
      />

      <div className="student-pagination">
        <span className="student-page-info">
          Showing {total ? (pagination.page - 1) * limit + 1 : 0}–
          {Math.min(pagination.page * limit, total)} of{" "}
          {total.toLocaleString("en-IN")}
        </span>
        <div className="student-page-links">
          {pagination.page > 1 ? (
            <Link
              className="student-page-link"
              href={hrefFor(pagination.page - 1)}
            >
              ← Previous
            </Link>
          ) : (
            <span className="student-page-link disabled">← Previous</span>
          )}
          {pagination.page < pagination.pages ? (
            <Link
              className="student-page-link"
              href={hrefFor(pagination.page + 1)}
            >
              Next →
            </Link>
          ) : (
            <span className="student-page-link disabled">Next →</span>
          )}
        </div>
      </div>
    </>
  );
}
