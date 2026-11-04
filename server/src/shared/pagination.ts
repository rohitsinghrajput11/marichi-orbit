export interface PageMeta {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

const PAGED = Symbol("paged");

export interface Paged<T> {
  [PAGED]: true;
  items: T[];
  meta: PageMeta;
}

export function paged<T>(items: T[], total: number, page: number, pageSize: number): Paged<T> {
  return { [PAGED]: true, items, meta: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) } };
}

export function isPaged(value: unknown): value is Paged<unknown> {
  return typeof value === "object" && value !== null && PAGED in value;
}

export function skipLimit(page: number, pageSize: number) {
  return { skip: (page - 1) * pageSize, limit: pageSize };
}
