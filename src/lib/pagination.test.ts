import { describe, expect, it } from 'vitest';
import { paginateIssues } from './pagination';

describe('issue pagination', () => {
  const issues = Array.from({ length: 137 }, (_, index) => index + 1);

  it('preserves filtered order and reports a partial last page', () => {
    expect(paginateIssues(issues, 2)).toMatchObject({
      pageCount: 6, currentPage: 2, firstShown: 26, lastShown: 50,
      pageItems: issues.slice(25, 50),
    });
    expect(paginateIssues(issues, 6)).toMatchObject({
      pageItems: issues.slice(125), firstShown: 126, lastShown: 137,
    });
  });

  it('clamps a page after results shrink and handles an empty collection', () => {
    expect(paginateIssues(issues.slice(0, 52), 6)).toMatchObject({
      pageCount: 3, currentPage: 3, firstShown: 51, lastShown: 52,
      pageItems: [51, 52],
    });
    expect(paginateIssues([], 3)).toMatchObject({
      pageCount: 0, currentPage: 1, firstShown: 0, lastShown: 0, pageItems: [],
    });
  });
});
