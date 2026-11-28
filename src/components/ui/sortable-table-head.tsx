import { ArrowUpDown, ChevronDown, ChevronUp } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { TableHead } from '@/components/ui/table';
import type { SortDirection } from '@/lib/sortUtils';

interface SortableTableHeadProps {
  active: boolean;
  children: React.ReactNode;
  className?: string;
  direction?: SortDirection;
  onClick: () => void;
}

export function SortableTableHead({
  active,
  children,
  className,
  direction,
  onClick,
}: SortableTableHeadProps) {
  const Icon = !active ? ArrowUpDown : direction === 'asc' ? ChevronUp : ChevronDown;

  return (
    <TableHead className={className}>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="-ml-3 h-8 px-3 text-muted-foreground hover:text-foreground"
        onClick={onClick}
      >
        <span>{children}</span>
        <Icon className="ml-2 h-4 w-4" />
      </Button>
    </TableHead>
  );
}
