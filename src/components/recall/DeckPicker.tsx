import { useState } from 'react';
import { Check, ChevronsUpDown } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList,
} from '@/components/ui/command';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { cn } from '@/lib/utils';
import { countsFor } from '@/lib/recall/store';
import type { RecallCard, RecallDeck } from '@/lib/recall/types';

interface DeckPickerProps {
  decks: RecallDeck[];
  cards: RecallCard[];
  now: number;
  /** 'all' or a deck id. */
  value: string;
  onChange: (id: string) => void;
  className?: string;
}

/**
 * Searchable deck selector — type to filter, pick to study. Replaces the
 * plain <select> so a long deck list stays navigable.
 */
export default function DeckPicker({ decks, cards, now, value, onChange, className }: DeckPickerProps) {
  const [open, setOpen] = useState(false);

  const allDue = countsFor(cards, 'all', now).due;
  const current =
    value === 'all'
      ? `All decks${allDue ? ` (${allDue} due)` : ''}`
      : decks.find((d) => d.id === value)?.name ?? 'All decks';

  const select = (id: string) => {
    onChange(id);
    setOpen(false);
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          role="combobox"
          aria-expanded={open}
          aria-label="Choose deck to study"
          className={cn('h-9 max-w-full justify-between bg-card font-medium', className)}
        >
          <span className="truncate">{current}</span>
          <ChevronsUpDown className="ml-2 h-3.5 w-3.5 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[280px] p-0" align="start">
        <Command>
          <CommandInput placeholder="Search decks…" />
          <CommandList>
            <CommandEmpty>No deck found.</CommandEmpty>
            <CommandGroup>
              <CommandItem value="All decks" onSelect={() => select('all')}>
                <Check className={cn('mr-2 h-4 w-4', value === 'all' ? 'opacity-100' : 'opacity-0')} />
                All decks
                {allDue ? <span className="ml-auto text-xs text-muted-foreground">{allDue} due</span> : null}
              </CommandItem>
              {decks.map((d) => {
                const due = countsFor(cards, d.id, now).due;
                return (
                  <CommandItem key={d.id} value={d.name} onSelect={() => select(d.id)}>
                    <Check className={cn('mr-2 h-4 w-4', value === d.id ? 'opacity-100' : 'opacity-0')} />
                    <span className="truncate">{d.name}</span>
                    {due ? <span className="ml-auto text-xs text-muted-foreground">{due} due</span> : null}
                  </CommandItem>
                );
              })}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
