export type SortDirection = 'asc' | 'desc';

export interface SortState<Key extends string> {
  key: Key;
  direction: SortDirection;
}

type SortValue = string | number | boolean | null | undefined;
type SortAccessor<T> = (item: T) => SortValue;

interface SortDefinition<T> {
  accessor: SortAccessor<T>;
  compare?: (left: SortValue, right: SortValue) => number;
}

type SortDefinitions<T, Key extends string> = Record<Key, SortAccessor<T> | SortDefinition<T>>;

function comparePrimitive(leftValue: SortValue, rightValue: SortValue) {
  if (leftValue == null && rightValue == null) return 0;
  if (leftValue == null) return 1;
  if (rightValue == null) return -1;

  if (typeof leftValue === 'number' && typeof rightValue === 'number') {
    return leftValue - rightValue;
  }

  if (typeof leftValue === 'boolean' && typeof rightValue === 'boolean') {
    return Number(leftValue) - Number(rightValue);
  }

  return leftValue
    .toString()
    .localeCompare(rightValue.toString(), undefined, {
      numeric: true,
      sensitivity: 'base',
    });
}

function resolveDefinition<T, Key extends string>(
  definitions: SortDefinitions<T, Key>,
  key: Key
): SortDefinition<T> {
  const definition = definitions[key];

  if (typeof definition === 'function') {
    return { accessor: definition };
  }

  return definition;
}

export function sortCollection<T, Key extends string>(
  items: T[],
  sortState: SortState<Key>,
  definitions: SortDefinitions<T, Key>
) {
  const { accessor, compare = comparePrimitive } = resolveDefinition(definitions, sortState.key);
  const direction = sortState.direction === 'asc' ? 1 : -1;

  return [...items].sort((left, right) => {
    const leftValue = accessor(left);
    const rightValue = accessor(right);

    return compare(leftValue, rightValue) * direction;
  });
}

function normalizeHumanNamePart(value: string) {
  return value
    .normalize('NFKD')
    .replace(/[^\w\s]/g, ' ')
    .replace(/_/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

export function compareHumanName(leftValue: SortValue, rightValue: SortValue) {
  const left = normalizeHumanNamePart(leftValue?.toString() ?? '');
  const right = normalizeHumanNamePart(rightValue?.toString() ?? '');

  const leftStartsWithDigit = /^\d/.test(left);
  const rightStartsWithDigit = /^\d/.test(right);

  if (leftStartsWithDigit !== rightStartsWithDigit) {
    return leftStartsWithDigit ? 1 : -1;
  }

  return left.localeCompare(right, undefined, {
    numeric: true,
    sensitivity: 'base',
  });
}
