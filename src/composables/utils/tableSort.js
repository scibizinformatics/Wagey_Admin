/**
 * Sorts a full row array the same way QTable's default client-side sorter does.
 *
 * Detached sticky headers (`StickyTableHead.vue`) replace QTable's own `<thead>`,
 * so pages that hand QTable an already-paginated slice have to sort the complete
 * filtered list themselves before slicing. Mirrors Quasar's default comparator:
 * null/undefined first, numbers numerically, booleans as 0/1, everything else as
 * lower-cased locale strings. Honours a column's `field` function, `rawSort` and
 * `sort` hooks, so a page's custom sort semantics survive the detach.
 *
 * Returns the original array untouched when there is nothing to sort by.
 */
export function sortRowsByColumn(rows, columns, sortBy, descending) {
  if (!sortBy || !Array.isArray(rows) || rows.length < 2) return rows
  const col = (columns || []).find((def) => def.name === sortBy)
  if (!col || col.field === undefined) return rows

  const dir = descending ? -1 : 1
  const val =
    typeof col.field === 'function' ? (row) => col.field(row) : (row) => row[col.field]

  return [...rows].sort((a, b) => {
    let A = val(a)
    let B = val(b)

    if (col.rawSort !== undefined) return col.rawSort(A, B, a, b) * dir
    if (A === null || A === undefined) return -1 * dir
    if (B === null || B === undefined) return Number(dir)
    if (col.sort !== undefined) return col.sort(A, B, a, b) * dir

    if (typeof A === 'number' && typeof B === 'number') return (A - B) * dir
    if (A instanceof Date && B instanceof Date) return (A.getTime() - B.getTime()) * dir
    if (typeof A === 'boolean' && typeof B === 'boolean') return (A - B) * dir

    ;[A, B] = [A, B].map((value) => String(value).toLocaleString().toLowerCase())
    return A < B ? -1 * dir : A === B ? 0 : dir
  })
}
