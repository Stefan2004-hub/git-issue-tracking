export const ISSUES_PER_PAGE = 25;

export function paginateIssues<T>(items: T[], requestedPage: number) {
  const pageCount = Math.ceil(items.length / ISSUES_PER_PAGE);
  const currentPage = Math.min(Math.max(requestedPage, 1), Math.max(pageCount, 1));
  const startIndex = (currentPage - 1) * ISSUES_PER_PAGE;
  return {
    pageCount,
    currentPage,
    pageItems: items.slice(startIndex, startIndex + ISSUES_PER_PAGE),
    firstShown: items.length === 0 ? 0 : startIndex + 1,
    lastShown: Math.min(startIndex + ISSUES_PER_PAGE, items.length),
  };
}
