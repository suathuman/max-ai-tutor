"use client";
// MAX-DESIGN.md §9.3 — SegmentedControl. Tek kontrol gibi görünür: paylaşılan
// çerçeve, iç ayırıcı, boşluksuz. İki ayrı kutu DEĞİL. Bayrak emojisi yok (D11).
import "./SegmentedControl.css";

export interface SegmentedItem {
  id: string;
  label: string;
  locked?: boolean;
  lockedMessage?: string;
}

export interface SegmentedControlProps {
  items: SegmentedItem[];
  value: string;
  onChange: (id: string) => void;
  onLockedTap?: (item: SegmentedItem) => void;
}

export function SegmentedControl({ items, value, onChange, onLockedTap }: SegmentedControlProps) {
  return (
    <div className="seg" role="tablist">
      {items.map((item) => (
        <button
          key={item.id}
          type="button"
          className="seg__item"
          role="tab"
          aria-selected={item.id === value}
          aria-disabled={item.locked || undefined}
          onClick={() => (item.locked ? onLockedTap?.(item) : onChange(item.id))}
        >
          {item.label}
        </button>
      ))}
    </div>
  );
}
