import * as React from "react";
import { Check, ChevronDown, X, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

interface MultiSelectOption {
  value: string;
  label: string;
  description?: string;
}

interface MultiSelectProps {
  options: MultiSelectOption[];
  selected: string[];
  onChange: (selected: string[]) => void;
  placeholder?: string;
  className?: string;
  maxDisplay?: number;
  searchable?: boolean;
  searchPlaceholder?: string;
  detailed?: boolean;
  ariaLabel?: string;
  showSelectAll?: boolean;
}

export function MultiSelect({
  options,
  selected,
  onChange,
  placeholder = "Selecione...",
  className,
  maxDisplay = 2,
  searchable = false,
  searchPlaceholder = "Buscar...",
  detailed = false,
  ariaLabel,
  showSelectAll = false,
}: MultiSelectProps) {
  const [open, setOpen] = React.useState(false);
  const [search, setSearch] = React.useState("");
  const inputRef = React.useRef<HTMLInputElement>(null);

  // Focus input when popover opens
  React.useEffect(() => {
    if (open && searchable) {
      setTimeout(() => inputRef.current?.focus(), 50);
    }
    if (!open) setSearch("");
  }, [open, searchable]);

  const toggle = (value: string) => {
    if (selected.includes(value)) {
      onChange(selected.filter((v) => v !== value));
    } else {
      onChange([...selected, value]);
    }
  };

  const selectedLabels = options.filter((o) => selected.includes(o.value));

  const filtered = search
    ? options.filter((o) => `${o.label} ${o.description ?? ""}`.toLowerCase().includes(search.toLowerCase()))
    : options;

  const allFilteredSelected = filtered.length > 0 && filtered.every((o) => selected.includes(o.value));
  const selectAllFiltered = () => {
    const merged = new Set(selected);
    filtered.forEach((o) => merged.add(o.value));
    onChange(Array.from(merged));
  };
  const clearSelection = () => {
    if (!search) {
      onChange([]);
      return;
    }
    const visible = new Set(filtered.map((o) => o.value));
    onChange(selected.filter((v) => !visible.has(v)));
  };

  return (
    <div className={detailed ? "space-y-2" : undefined}>
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          role="combobox"
          aria-expanded={open}
          aria-label={ariaLabel}
          className={cn("justify-between font-normal h-9", className)}
        >
          <span className="truncate text-sm">
            {selected.length === 0
              ? placeholder
              : !detailed && selected.length <= maxDisplay
              ? selectedLabels.map((o) => o.label).join(", ")
              : `${selected.length} selecionados`}
          </span>
          <ChevronDown className="ml-1 h-4 w-4 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className={cn("p-0", detailed ? "w-[max(480px,var(--radix-popover-trigger-width))] max-w-[calc(100vw-2rem)]" : "w-[240px]")} align="start" collisionPadding={16}>
        {searchable && (
          <div className="p-2 border-b">
            <div className="relative">
              <Search className="absolute left-2 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
              <Input
                ref={inputRef}
                placeholder={searchPlaceholder}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="h-8 pl-7 text-sm"
              />
            </div>
          </div>
        )}
        <div className="max-h-[280px] overflow-y-auto p-1">
          {showSelectAll ? (
            <div className="mb-1 flex items-center justify-between gap-2 border-b px-1 pb-1.5">
              <button
                type="button"
                disabled={allFilteredSelected || filtered.length === 0}
                className="rounded-sm px-2 py-1 text-xs font-medium text-primary hover:bg-accent disabled:cursor-not-allowed disabled:opacity-50"
                onClick={selectAllFiltered}
              >
                Selecionar todos
              </button>
              <button
                type="button"
                disabled={selected.length === 0}
                className="flex items-center gap-1 rounded-sm px-2 py-1 text-xs text-muted-foreground hover:bg-accent disabled:cursor-not-allowed disabled:opacity-50"
                onClick={clearSelection}
              >
                <X className="h-3 w-3" />
                Desmarcar todos
              </button>
            </div>
          ) : selected.length > 0 && (
            <button
              type="button"
              className="flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-xs text-muted-foreground hover:bg-accent"
              onClick={() => onChange([])}
            >
              <X className="h-3 w-3" />
              Limpar seleção
            </button>
          )}
          {filtered.length === 0 && (
            <p className="text-xs text-muted-foreground text-center py-3">Nenhum resultado</p>
          )}
          {filtered.map((option) => {
            const isSelected = selected.includes(option.value);
            return (
              <button
                key={option.value}
                role={detailed ? "checkbox" : undefined}
                aria-checked={detailed ? isSelected : undefined}
                aria-label={detailed ? option.label : undefined}
                className={cn(
                  "flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-sm hover:bg-accent cursor-pointer",
                  detailed && "items-start gap-3 px-3 py-3 text-left",
                  isSelected && "bg-accent/50"
                )}
                onClick={() => toggle(option.value)}
              >
                <div
                  className={cn(
                    "flex h-4 w-4 shrink-0 items-center justify-center rounded-sm border border-primary",
                    isSelected ? "bg-primary text-primary-foreground" : "opacity-50"
                  )}
                >
                  {isSelected && <Check className="h-3 w-3" />}
                </div>
                <span className={detailed ? "min-w-0 flex-1 whitespace-normal break-words text-left" : "truncate"}>
                  <span className={detailed ? "block font-medium" : undefined}>{option.label}</span>
                  {option.description && <span className="mt-1 block text-xs text-muted-foreground">{option.description}</span>}
                </span>
              </button>
            );
          })}
        </div>
      </PopoverContent>
    </Popover>
    {detailed && selected.length > 0 && <ul aria-label="Selecionados" className={cn("grid gap-2", selected.length > 4 && "max-h-40 overflow-y-auto pr-1")}>
      {selected.map(value => {
        const option = options.find(o => o.value === value);
        return <li key={value} className="flex min-w-0 items-start gap-2 rounded-md border bg-muted/30 px-3 py-2">
          <span className="min-w-0 flex-1 break-words text-sm"><span className="block font-medium">{option?.label ?? "Seleção indisponível"}</span>{option?.description && <span className="mt-0.5 block text-xs text-muted-foreground">{option.description}</span>}</span>
          <button type="button" aria-label={`Remover ${option?.label ?? "seleção"}`} onClick={() => onChange(selected.filter(v => v !== value))} className="shrink-0 rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"><X className="h-4 w-4" /></button>
        </li>;
      })}
    </ul>}
    </div>
  );
}
